"use client";

import { useRef, useState } from "react";
import { extend, useFrame, useThree, type ThreeElement } from "@react-three/fiber";
import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, ShaderMaterial, Vector2, Vector3, type IUniform, type Mesh } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { stormWind } from "@/lib/lighthouse/storm";
import { tiers } from "@/lib/quality";
import { generator } from "@/lib/random";
import { store } from "@/lib/store";
import { chainExpandGlsl, chainOverGlsl } from "@/scene/chain";
import { createStorm, stormAt, stormTime } from "@/scene/direction";
import { beamsGlsl, beamsUniforms } from "@/scene/lantern/beams";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { sprayLightGlsl } from "@/scene/storm/sprayLight";

/**
 * The storm's rain (docs/ART_DIRECTION.md, Signature moments 7): stateless streaks, each a function of the storm's time
 * (the deck's, never the shifted time of the waves), driven down the wind. Near the eye they fall in a box that goes with
 * it and wraps, faint in what light the deck lets through. The rest are drawn only where a light finds them: in the three
 * beams as they sweep, and round the lantern. Their number follows the rain and the tier.
 */
const streakCount = 8000;

/** By eye. Metres and seconds. */
const rainLook = {
  /** Shares of the streaks: round the eye, in the beams, round the lantern. */
  shares: [0.7, 0.19, 0.11],
  /** The box round the eye, across and high, and how far before the eye its middle stands. */
  box: [54, 36],
  before: 22,
  /** The slowest and the fastest fall, and the wind that carries the drops, metres a second. */
  falls: [7.5, 10],
  wind: 12,
  /** How long the eye holds a drop: a streak is what it falls in this time. */
  exposure: 0.05,
  /** A streak's half width, near the eye and in the light far off, and how much of the light behind it hides. */
  widths: [0.005, 0.026],
  covers: [0.5, 0.8],
  /** How far out along a beam and round the lantern the lit drops reach. */
  beam: 66,
  lantern: 24,
} as const;

const rainUniforms = {
  uRainTime: { value: 0 },
  /** The middle of the box, from the eye. */
  uRainBefore: { value: new Vector3() },
  /** The tier's share of the streaks; the fewer there are, the plainer each. */
  uRainShare: { value: 1 },
  /** The drawing buffer's height. */
  uRainPixels: { value: 1 },
} satisfies Record<string, IUniform>;

/** One quad, and for each streak its kind (its place in rainLook.shares) with seven random numbers; every part of the list holds the kinds alike. */
function createRain(): InstancedBufferGeometry {
  const random = generator(67);
  const first = new Float32Array(streakCount * 4);
  const second = new Float32Array(streakCount * 4);
  for (let i = 0; i < streakCount; i += 1) {
    const pick = random();
    const kind = pick < rainLook.shares[0] ? 0 : pick < rainLook.shares[0] + rainLook.shares[1] ? 1 : 2;
    first.set([random(), random(), random(), random()], i * 4);
    second.set([random(), random(), random(), kind], i * 4);
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setAttribute("aSeed", new InstancedBufferAttribute(first, 4));
  geometry.setAttribute("aMore", new InstancedBufferAttribute(second, 4));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = streakCount;
  return geometry;
}

class RainMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { ...atmosphere, ...beamsUniforms, ...rainUniforms },
      vertexShader: /* glsl */ `
        #include <common>
        attribute vec4 aSeed;
        attribute vec4 aMore;
        uniform float uRainTime;
        uniform vec3 uRainBefore;
        uniform float uRainShare;
        uniform float uRainPixels;
        varying vec2 vCorner;
        varying float vCover;
        varying vec3 vLight;
        ${noiseGlsl}
        ${skyGlsl}
        ${beamsGlsl}
        ${sprayLightGlsl}

        // A value wrapped to half a period either side of 0.
        vec3 around(vec3 value, vec3 period) {
          return mod(value + 0.5 * period, period) - 0.5 * period;
        }

        void main() {
          vCorner = position.xy;
          vCover = 0.0;
          vLight = vec3(0.0);
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);

          float fall = mix(${float(rainLook.falls[0])}, ${float(rainLook.falls[1])}, aSeed.w);
          float carried = ${float(rainLook.wind)} * (0.85 + 0.3 * aMore.x);
          vec3 speed = vec3(${float(stormWind.x)} * carried, -fall, ${float(stormWind.z)} * carried);
          vec3 p;
          float half_;
          float cover;
          // Near the eye the moon's silver, in the lamp's light hardly any of it.
          float shade = aMore.w < 0.5 ? 0.75 : 0.2;
          if (aMore.w < 0.5) {
            // Round the eye: the box goes with it, and fades toward its sides, so no streak comes or goes there.
            const vec3 box = vec3(${float(rainLook.box[0])}, ${float(rainLook.box[1])}, ${float(rainLook.box[0])});
            vec3 q = around(aSeed.xyz * box + speed * uRainTime - uRainBefore, box);
            float side = 2.0 * max(abs(q.x), abs(q.z)) / box.x;
            q += uRainBefore;
            p = cameraPosition + q;
            half_ = ${float(rainLook.widths[0])} * (0.7 + 0.6 * aMore.y);
            // It comes in sheets, driven down the wind.
            float sheet = gradientNoise(p.xz * 0.045 - speed.xz * (0.045 * uRainTime)).x;
            cover = ${float(rainLook.covers[0])} * (0.75 + 0.9 * sheet) * (1.0 - smoothstep(0.75, 1.0, side)) * smoothstep(1.5, 4.0, length(q));
          } else if (aMore.w < 1.5) {
            // In a beam: the drops of the whole circle that fall through its plane at one distance, of which the one nearest
            // to the beam is drawn, so each stays where it falls while the beam sweeps over it.
            vec3 axis = uBeamAxes[int(aMore.y * 2.999)];
            float reach = 3.0 + ${float(rainLook.beam - 3)} * aSeed.z;
            float radius = (reach + beamApex) * beamTan;
            float high = 2.4 * radius;
            float turns = aSeed.y - fall * uRainTime / high;
            float above = (fract(turns) - 0.5) * high;
            float apart = PI2 / max(floor(PI2 * reach / (5.4 * radius)), 1.0);
            float place = apart * fract(aSeed.x + 0.618034 * mod(floor(turns), 1024.0));
            float angle = atan(axis.z, axis.x);
            angle += mod(place - angle + 0.5 * apart, apart) - 0.5 * apart;
            p = beamFocus + vec3(cos(angle) * reach, 0.0, sin(angle) * reach) - speed * (above / fall);
            vec3 q = p - beamFocus;
            float along = dot(q, axis);
            half_ = ${float(rainLook.widths[1])};
            cover = ${float(rainLook.covers[1])} * (1.0 - smoothstep(0.5, 1.05, length(q - along * axis) / max((along + beamApex) * beamTan, 1e-3)));
          } else {
            // Round the lantern, in the light the lens spills: none inside it.
            const vec3 room = vec3(${float(rainLook.lantern)});
            vec3 q = around(aSeed.xyz * room + speed * uRainTime, room);
            p = beamFocus + q;
            float apart = length(q);
            half_ = ${float(rainLook.widths[1])};
            cover = ${float(rainLook.covers[1])} * (1.0 - smoothstep(0.3, 1.0, 2.0 * apart / room.x)) * step(2.9, max(length(q.xz), q.y - 2.0));
          }
          if (aMore.w > 0.5) cover *= smoothstep(0.0, 0.2, uBeamLight.y);
          if (cover <= 0.004) return;

          p += speed * (0.5 * ${float(rainLook.exposure)} * position.x);
          vec3 toEye = cameraPosition - p;
          float distance = max(length(toEye), 1e-3);
          vec3 across = cross(toEye / distance, speed);
          across /= max(length(across), 1e-3);
          // A streak thinner than a pixel is drawn that wide and as much fainter.
          float metre = projectionMatrix[1][1] * 0.5 * uRainPixels / distance;
          float drawn = max(half_, 0.6 / metre);
          p += across * position.y * drawn;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          vCover = min(cover * min(half_ / drawn, 1.0) * pow(uRainShare, -0.4), 1.0);
          vLight = applyFog(sprayLight(p, shade), p);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${chainExpandGlsl}
        ${chainOverGlsl}
        uniform vec3 uHorizon;
        varying vec2 vCorner;
        varying float vCover;
        varying vec3 vLight;
        void main() {
          float cover = vCover * (1.0 - vCorner.y * vCorner.y) * (1.0 - smoothstep(0.4, 1.0, abs(vCorner.x)));
          if (cover < 0.004) discard;
          #ifdef TONE_MAPPING
            gl_FragColor = chainOver(vLight, cover, uHorizon);
          #else
            gl_FragColor = vec4(vLight, cover);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          #endif
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  }
}

extend({ RainMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    rainMaterial: ThreeElement<typeof RainMaterial>;
  }
}

/** Mounted from the start, so its program compiles with the rest, and drawn only while it rains. */
export function Rain() {
  const [geometry] = useState(createRain);
  const mesh = useRef<Mesh<InstancedBufferGeometry>>(null);
  const weather = useRef(createStorm());
  const size = useRef(new Vector2());
  const gl = useThree((state) => state.gl);

  useFrame((state) => {
    const rain = mesh.current;
    if (!rain) return;
    const { position } = store.story;
    const share = tiers[store.tier].particles;
    const count = Math.round(streakCount * share * stormAt(position, weather.current).rain);
    rain.visible = count > 0;
    if (!rain.visible) return;
    rain.geometry.instanceCount = count;
    rainUniforms.uRainTime.value = stormTime(position, store.clock.time, store.motion === "still");
    state.camera.getWorldDirection(rainUniforms.uRainBefore.value).setY(0).normalize().multiplyScalar(rainLook.before);
    rainUniforms.uRainShare.value = share;
    rainUniforms.uRainPixels.value = gl.getDrawingBufferSize(size.current).y;
  });

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={glassRenderOrder.glazing + 6}>
      <rainMaterial />
    </mesh>
  );
}
