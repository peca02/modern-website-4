"use client";

import { useRef, useState } from "react";
import { extend, useFrame, useThree, type ThreeElement } from "@react-three/fiber";
import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, ShaderMaterial, Vector2, type IUniform, type Mesh } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { breakCount, strikeToFace, stormWind } from "@/lib/lighthouse/storm";
import { towerProfileGlsl } from "@/lib/lighthouse/tower";
import { tiers } from "@/lib/quality";
import { generator } from "@/lib/random";
import { store } from "@/lib/store";
import { chainExpandGlsl, chainOverGlsl } from "@/scene/chain";
import { beamsGlsl, beamsUniforms } from "@/scene/lantern/beams";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { breakUniforms } from "@/scene/storm/breaks";
import { createSprayField, sprayTiles } from "@/scene/storm/sprayField";
import { sprayLightGlsl } from "@/scene/storm/sprayLight";

/**
 * The spray of the storm's waves breaking on the tower (docs/ART_DIRECTION.md, Signature moments 7): stateless clumps of
 * water, each a function of the seconds since its wave struck (scene/storm/breaks.ts), thrown in jets up the tower's
 * face and in a wall off the reef's edge, slowed by the air, torn off down the wind and round the tower, and falling
 * back. A clump is a quad drawn out along its flight, cut from the spray field by a threshold that rises as it ages, so
 * it tears into threads and drops (scene/storm/sprayField.ts). Lit by the moon, the sky, the beams it crosses and the
 * lantern's own glow. The same clumps serve every break, each with its own jets; the tier sets their share.
 */
const clumpCount = 8000;

/** The throw and the look, by eye. Metres and seconds. */
const sprayLook = {
  /**
   * Shares of the clumps, in the order they are drawn: the bodies of the jets up the face and of the wall off the reef's
   * edge, broad and soft-edged, then over them the threads of both, fine and crisp, then single drops flung with the jets.
   */
  shares: [0.16, 0.07, 0.37, 0.14, 0.26],
  /** Jets a break. */
  count: 26,
  /** The wind that carries the drops, metres a second. */
  wind: 14,
  /** By then everything a wave threw has fallen or torn apart. */
  life: 9,
  /** Metres from the tower beyond which the spray is not drawn, and from which it is whole. */
  far: [900, 500],
  /** How much of its light a clump on the plume's side away from the moon keeps. */
  shade: 0.34,
} as const;

const sprayUniforms = {
  ...breakUniforms,
  /** The tier's share of the clumps; the fewer there are, the larger each. */
  uSprayShare: { value: 1 },
  /** The drawing buffer's height. */
  uSprayPixels: { value: 1 },
} satisfies Record<string, IUniform>;

/**
 * One quad a clump, its corners in `position` with its kind (its place in sprayLook.shares), and eight random numbers a
 * clump, repeated by three instances for the three breaks. Within a kind the clumps are drawn from the darkest to the
 * brightest, so the bright torn edges lie over the body.
 */
function createSpray(): InstancedBufferGeometry {
  const random = generator(41);
  const clumps = sprayLook.shares
    .flatMap((share, kind) => Array.from({ length: Math.round(clumpCount * share) }, () => ({ kind, seeds: Array.from({ length: 8 }, random) })))
    .sort((a, b) => a.kind - b.kind || (a.seeds[7] ?? 0) - (b.seeds[7] ?? 0));
  const corners = new Float32Array(clumpCount * 12);
  const first = new Float32Array(clumpCount * 16);
  const second = new Float32Array(clumpCount * 16);
  const index = new Uint32Array(clumpCount * 6);
  clumps.forEach(({ kind, seeds }, i) => {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x = 0, y = 0], k) => {
      corners.set([x, y, kind], i * 12 + k * 3);
      first.set(seeds.slice(0, 4), i * 16 + k * 4);
      second.set(seeds.slice(4, 8), i * 16 + k * 4);
    });
    const at = i * 4;
    index.set([at, at + 1, at + 2, at, at + 2, at + 3], i * 6);
  });
  const geometry = new InstancedBufferGeometry();
  geometry.instanceCount = breakCount;
  geometry.setAttribute("position", new BufferAttribute(corners, 3));
  geometry.setAttribute("aSeed", new BufferAttribute(first, 4));
  geometry.setAttribute("aMore", new BufferAttribute(second, 4));
  geometry.setAttribute("aBreak", new InstancedBufferAttribute(Float32Array.from({ length: breakCount }, (_, k) => k), 1));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}

class StormSprayMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { ...atmosphere, ...beamsUniforms, ...sprayUniforms, uSprayField: { value: createSprayField() } },
      vertexShader: /* glsl */ `
        #include <common>
        attribute vec4 aSeed;
        attribute vec4 aMore;
        attribute float aBreak;
        uniform vec4 uBreaks[${breakCount}];
        uniform float uBreakTops[${breakCount}];
        uniform float uSprayShare;
        uniform float uSprayPixels;
        varying vec2 vField;
        varying vec2 vCorner;
        varying vec4 vLook;
        varying float vEdge;
        varying vec3 vLight;
        ${noiseGlsl}
        ${skyGlsl}
        ${beamsGlsl}
        ${sprayLightGlsl}
        ${towerProfileGlsl}

        const vec2 wind = vec2(${float(stormWind.x)}, ${float(stormWind.z)});

        // Two numbers from -1 to 1 of a break's own for one of its jets.
        vec2 own(float jet, float set, float number) {
          return noiseGradient(vec2(jet + 40.0 * set, floor(number * 4096.0)));
        }

        // The outline the water parts round: the tower, its gallery and its lantern.
        float outline(float y) {
          float r = mix(towerRadius(max(y, 0.0)) + 0.25, 3.8, smoothstep(42.6, 44.6, y));
          return mix(r, 2.7, smoothstep(46.2, 47.0, y)) * (1.0 - smoothstep(50.0, 53.0, y));
        }

        // Where a clump thrown from a place at a speed is after t seconds: gravity, the air's drag and the wind it carries,
        // and pushed out round the tower. w is how clear of the wall it flies: what the wind drives straight at the tower
        // would whip round it, so it goes over into the water on the wall (scene/storm/WallWater.tsx) instead.
        vec4 flown(vec3 from, vec3 speed, float drag, float gust, float t) {
          float e = (1.0 - exp(-drag * t)) / drag;
          vec3 settled = vec3(wind.x * gust, -9.81 / drag, wind.y * gust);
          vec3 p = from + settled * t + (speed - settled) * e;
          float r = max(length(p.xz), 1e-3);
          float o = outline(p.y);
          float pushed = sqrt(sqrt(r * r * r * r + o * o * o * o));
          p.xz *= pushed / r;
          return vec4(p, smoothstep(0.22, 0.5, r / max(o, 0.1)));
        }

        void main() {
          vec4 struck = uBreaks[int(aBreak + 0.5)];
          float top = uBreakTops[int(aBreak + 0.5)];
          bool drop = position.z > 3.5;
          bool fine = position.z > 1.5;
          bool reef = position.z > 0.5 && position.z < 1.5 || position.z > 2.5 && !drop;
          float number = struck.w;
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          vLook = vec4(0.0);
          vEdge = 0.1;
          vLight = vec3(0.0);
          vField = vec2(0.0);
          vCorner = position.xy;
          // A small break throws less water, not fainter: faded, it would read as mist.
          if (struck.z <= 0.0 || struck.x > ${float(sprayLook.life)} || aSeed.w > uSprayShare * struck.z) return;

          vec3 from;
          vec3 speed;
          float drag;
          float start;
          float life;
          float size;
          float tone;
          vec2 moonward = uSunDirection.xz / max(length(uSunDirection.xz), 1e-3);
          if (!reef) {
            // Up the face in jets: each its own place, lean, fan and force, its clumps strung out from its foot to its tip.
            float jet = floor(aSeed.x * ${float(sprayLook.count)});
            vec2 a = own(jet, 0.0, number);
            vec2 b = own(jet, 1.0, number);
            vec2 c = own(jet, 2.0, number);
            float loose = drop ? 2.8 : 1.0;
            float angle = 1.45 * a.x - 0.25;
            float force = struck.y * (0.82 + 0.2 * a.y) * (1.0 - 0.16 * angle * angle);
            float along = drop ? 0.5 + 0.56 * aSeed.z : 0.25 + 0.75 * pow(aSeed.z, 0.6);
            float lean = 0.05 + 0.2 * b.x * b.x + 0.07 * loose * aMore.x;
            float fan = 0.3 * angle + 0.16 * b.y + 0.12 * loose * (aMore.y - 0.5);
            vec2 outward = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * -wind;
            vec2 across = vec2(-outward.y, outward.x);
            float foot = top - 3.0 + 4.0 * aMore.z;
            from = vec3(outward.x, 0.0, outward.y) * 0.6 * outline(foot) + vec3(across.x, 0.0, across.y) * (1.8 * (aMore.y - 0.5));
            from.y = foot;
            speed = force * along * normalize(vec3(outward.x * lean + across.x * fan, 1.0, outward.y * lean + across.y * fan));
            // The foot of a jet goes on rising after its tip has left.
            start = ${float(strikeToFace)} + 0.3 * (0.5 + 0.5 * c.x) + (1.7 - 1.3 * along) * aSeed.y * aSeed.y;
            drag = drop ? 0.35 + 0.8 * aMore.x : 0.16 + 0.22 * aSeed.y;
            life = drop ? 3.0 + 3.5 * aSeed.y : (3.2 + 2.8 * aMore.w) * (fine ? 1.0 : 0.85);
            float large = fract(aSeed.x * 977.0);
            size = drop ? 0.03 + 0.05 * large * large * large : fine ? 0.06 + 0.16 * large * large : 0.6 + 0.9 * large;
            // A jet is round: the moon lights its right side and its tip, its foot stands in its own shade.
            tone = 0.48 + 0.5 * along * along + 0.5 * dot(across, moonward) * (aMore.y - 0.5) + 0.8 * gradientNoise(vec2(5.0 * angle, 3.5 * along + 9.0 * number)).x;
          } else {
            // A wall of water where the crest trips over the reef's edge, lumpy along it, thrown up and on with the wave.
            float angle = (aSeed.x * 2.0 - 1.0) * 1.3;
            vec2 a = own(floor(aSeed.x * 13.0), 3.0, number);
            vec2 outward = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * -wind;
            float reach = 10.0 + 8.0 * aSeed.y;
            from = vec3(outward.x * reach, top - 2.5 + 2.0 * aMore.z, outward.y * reach);
            float force = struck.y * (0.42 + 0.14 * a.x) * (0.3 + 0.7 * pow(aSeed.z, 0.7));
            speed = vec3(0.0, force, 0.0) + vec3(wind.x, 0.0, wind.y) * (3.0 + 4.0 * aMore.x) + 0.16 * force * vec3(aMore.x - 0.5, 0.0, aMore.y - 0.5);
            start = max(18.0 - reach, 0.0) / 13.0 + 0.5 * aMore.w;
            drag = 0.25 + 0.4 * aSeed.y;
            life = (1.8 + 2.2 * aMore.w) * (fine ? 1.0 : 0.85);
            size = fine ? 0.06 + 0.14 * aMore.x : 0.6 + 0.8 * aMore.x * aMore.x;
            tone = 0.42 + 0.6 * aSeed.z * aSeed.z + 0.8 * gradientNoise(vec2(6.0 * angle, 2.5 * aSeed.z + 9.0 * number)).x;
          }

          float t = struck.x - start;
          if (t <= 0.0 || t >= life) return;
          float age = t / life;
          float gust = ${float(sprayLook.wind)} * (0.75 + 0.5 * aMore.x);
          vec4 now = flown(from, speed, drag, gust, t);
          if (now.w <= 0.0) return;
          vec3 p = now.xyz;
          vec3 before = flown(from, speed, drag, gust, max(t - 0.03, 0.0)).xyz;
          vec3 moving = (p - before) / max(min(t, 0.03), 1e-3);

          // A body swells as it tears, a thread thins, and both are drawn out along their flight by as much as they move in
          // about a twentieth of a second.
          float swell = 0.35 + 0.65 * smoothstep(0.0, 0.35, t);
          swell *= fine ? 1.0 - 0.6 * smoothstep(0.2, 0.7, age) : 1.0 + 0.3 * t;
          vec3 toEye = cameraPosition - p;
          float distance = max(length(toEye), 1e-3);
          vec3 view = toEye / distance;
          vec3 flat_ = moving - dot(moving, view) * view;
          float pace = length(flat_);
          vec3 along = pace > 1e-3 ? flat_ / pace : normalize(cross(vec3(0.0, 1.0, 0.0), view));
          vec3 across = cross(view, along);
          float wide = drop ? size : size * swell * pow(uSprayShare, -0.25);
          float metre = projectionMatrix[1][1] * 0.5 * uSprayPixels / distance;
          // A drop thinner than two pixels is drawn that wide and as much fainter.
          float drawn = max(wide, 0.8 / metre);
          float length_ = drawn * (drop ? 1.0 : 1.5) + 0.035 * min(pace, 30.0) * (0.6 + 0.8 * aMore.y);
          p += along * position.x * length_ + across * position.y * drawn;

          vec4 clip = projectionMatrix * viewMatrix * vec4(p, 1.0);
          gl_Position = clip;
          float tile = floor(aMore.z * ${float(sprayTiles[0] * sprayTiles[1])});
          vec2 corner = vec2(position.x, aMore.x < 0.5 ? position.y : -position.y) * 0.5 + 0.5;
          vField = (vec2(mod(tile, ${float(sprayTiles[0])}), floor(tile / ${float(sprayTiles[0])})) + corner) / vec2(${float(sprayTiles[0])}, ${float(sprayTiles[1])});

          // How torn it is, how much of it shows, and whether it is large enough on screen for the field to show in it.
          float torn = mix(0.1, 1.05, age * age * (3.0 - 2.0 * age));
          float cover = now.w * (fine ? 1.0 : 1.0 - 0.3 * smoothstep(0.3, 0.8, age)) * min(wide / drawn, 1.0) * (1.0 - smoothstep(${float(sprayLook.far[1])}, ${float(sprayLook.far[0])}, distance));
          float detail = drop ? 0.0 : smoothstep(1.8, 4.0, drawn * metre);
          vEdge = fine ? 0.09 : mix(0.24, 0.13, smoothstep(0.15, 0.6, age));
          // The threshold stays an edge above nothing, or the quad's empty corners would show.
          vLook = vec4(max(torn, vEdge + 0.02), cover, detail, 1.0 - smoothstep(0.6, 1.0, age));

          // The moon stands high to one side: the side of the plume toward it is bright, the inside and the far side shaded.
          float toward = dot(p.xz, moonward) / 9.0 + 0.03 * (p.y - 22.0);
          float shade = mix(${float(sprayLook.shade)}, 1.0, smoothstep(-1.1, 1.0, toward)) * (tone + 0.3 * aMore.w);
          vLight = applyFog(sprayLight(p, shade), p);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${chainExpandGlsl}
        ${chainOverGlsl}
        uniform sampler2D uSprayField;
        uniform vec3 uHorizon;
        varying vec2 vField;
        varying vec2 vCorner;
        varying vec4 vLook;
        varying float vEdge;
        varying vec3 vLight;
        void main() {
          // Water at this point while the field outlasts the clump's age. A clump keeps one colour to its edge, or each
          // would show its own outline in the white of the others.
          float lasts = texture2D(uSprayField, vField).r;
          float water = smoothstep(vLook.x - vEdge, vLook.x + vEdge, lasts);
          float drop = smoothstep(0.0, 0.6, 1.0 - dot(vCorner, vCorner)) * vLook.w;
          float cover = vLook.y * mix(0.9 * drop, 0.9 * water, vLook.z);
          if (cover < 0.01) discard;
          vec3 colour = vLight * mix(1.0, 0.7 + 0.6 * lasts, vLook.z);
          #ifdef TONE_MAPPING
            gl_FragColor = chainOver(colour, cover, uHorizon);
          #else
            gl_FragColor = vec4(colour, cover);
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

extend({ StormSprayMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    stormSprayMaterial: ThreeElement<typeof StormSprayMaterial>;
  }
}

/** Mounted from the start, so its program compiles with the rest, and drawn only while a break's water is in the air. */
export function StormSpray() {
  const [geometry] = useState(createSpray);
  const mesh = useRef<Mesh>(null);
  const size = useRef(new Vector2());
  const gl = useThree((state) => state.gl);

  useFrame((state) => {
    const spray = mesh.current;
    if (!spray) return;
    const { x, z } = state.camera.position;
    const thrown = breakUniforms.uBreaks.value.some((entry) => entry.z > 0 && entry.x < sprayLook.life);
    spray.visible = thrown && Math.hypot(x, z) < sprayLook.far[0];
    if (!spray.visible) return;
    sprayUniforms.uSprayShare.value = tiers[store.tier].spray;
    sprayUniforms.uSprayPixels.value = gl.getDrawingBufferSize(size.current).y;
  });

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={glassRenderOrder.glazing + 5}>
      <stormSprayMaterial />
    </mesh>
  );
}
