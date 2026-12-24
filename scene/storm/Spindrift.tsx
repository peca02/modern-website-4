"use client";

import { useRef, useState } from "react";
import { extend, useFrame, useThree, type ThreeElement } from "@react-three/fiber";
import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, ShaderMaterial, Vector2, type IUniform, type Mesh } from "three";
import { seaState } from "@/lib/beats";
import { float, floatArray } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { seaGlsl, stormPhases, stormWaveCount, stormWaves, waveCount, wavePhases, waves } from "@/lib/lighthouse/sea";
import { stormWind } from "@/lib/lighthouse/storm";
import { tideHeight } from "@/lib/lighthouse/tide";
import { tiers } from "@/lib/quality";
import { generator } from "@/lib/random";
import { store } from "@/lib/store";
import { createStorm, stormAt } from "@/scene/direction";
import { beamsGlsl, beamsUniforms } from "@/scene/lantern/beams";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { sprayField, sprayFragment, sprayTiles } from "@/scene/storm/sprayField";
import { sprayLightGlsl } from "@/scene/storm/sprayLight";
import { waveTime } from "@/scene/storm/waves";

/**
 * Spindrift (docs/ART_DIRECTION.md, Signature moments 7): threads and drops the wind tears off the storm's crests and
 * carries low over the water. Stateless: a thread lives a second or two, again and again, each time from another place on
 * the crest that stands nearest to its own, found from the waves (lib/lighthouse/sea.ts) as they stood when it was torn off.
 */
const threadCount = 16000;

/** By eye. Metres and seconds. */
const driftLook = {
  /** The water before the eye that the threads come from: its side, and how far before the eye its middle lies. */
  side: 150,
  before: 70,
  /** The gusts that carry them, metres a second: a little faster than the crests run. */
  gust: [15, 25],
  life: [0.7, 1.9],
  /** A crest is torn from the first height above still water and whole at the second. */
  torn: [1.8, 4],
} as const;

const driftUniforms = {
  uSeaPhase: { value: new Float32Array(waveCount) },
  uSeaWaves: { value: waveCount },
  uSeaAmplitude: { value: 1 },
  uStormSea: { value: 0 },
  uStormPhase: { value: new Float32Array(stormWaveCount) },
  uDriftLevel: { value: 0 },
  uDriftTime: { value: 0 },
  uDriftCentre: { value: new Vector2() },
  uDriftShare: { value: 0 },
  uDriftPixels: { value: 1 },
} satisfies Record<string, IUniform>;

function createDrift(): InstancedBufferGeometry {
  const random = generator(83);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setAttribute("aSeed", new InstancedBufferAttribute(Float32Array.from({ length: threadCount * 4 }, random), 4));
  geometry.setAttribute("aMore", new InstancedBufferAttribute(Float32Array.from({ length: threadCount * 4 }, random), 4));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = threadCount;
  return geometry;
}

class SpindriftMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { ...atmosphere, ...beamsUniforms, ...driftUniforms, uSprayField: { value: sprayField() } },
      vertexShader: /* glsl */ `
        #include <common>
        attribute vec4 aSeed;
        attribute vec4 aMore;
        uniform float uDriftLevel;
        uniform float uDriftTime;
        uniform vec2 uDriftCentre;
        uniform float uDriftShare;
        uniform float uDriftPixels;
        varying vec2 vField;
        varying vec2 vCorner;
        varying vec4 vLook;
        varying float vEdge;
        varying vec3 vLight;
        ${noiseGlsl}
        ${seaGlsl}
        ${skyGlsl}
        ${beamsGlsl}
        ${sprayLightGlsl}
        ${floatArray("seaOmega", waves.map((wave) => wave.omega))}
        ${floatArray("stormOmega", stormWaves.map((wave) => wave.omega))}

        const vec2 wind = vec2(${float(stormWind.x)}, ${float(stormWind.z)});

        // The storm's height, its slope and its curve down the wind at a grid point, some seconds ago.
        vec3 stormRise(vec2 p, float ago) {
          vec3 rise = vec3(0.0);
          for (int i = 0; i < STORM_WAVES; i++) {
            float k = stormK[i] * dot(stormDirection[i], wind);
            float theta = stormK[i] * dot(stormDirection[i], p) + stormPhase0[i] - uStormPhase[i] + stormOmega[i] * ago;
            rise += stormA[i] * vec3(cos(theta), -k * sin(theta), -k * k * cos(theta));
          }
          return rise * uStormSea;
        }

        // Where the whole sea had moved a grid point, some seconds ago.
        vec3 seaThen(vec2 p, float ago) {
          vec3 offset = vec3(0.0);
          for (int i = 0; i < SEA_WAVES; i++) {
            if (i >= uSeaWaves) break;
            float theta = seaK[i] * dot(seaDirection[i], p) + seaPhase0[i] - uSeaPhase[i] + seaOmega[i] * ago;
            offset.xz -= seaChop * seaA[i] * uSeaAmplitude * seaDirection[i] * sin(theta);
            offset.y += seaA[i] * uSeaAmplitude * cos(theta);
          }
          for (int i = 0; i < STORM_WAVES; i++) {
            float theta = stormK[i] * dot(stormDirection[i], p) + stormPhase0[i] - uStormPhase[i] + stormOmega[i] * ago;
            offset.xz -= seaChop * stormA[i] * uStormSea * stormDirection[i] * sin(theta);
            offset.y += stormA[i] * uStormSea * cos(theta);
          }
          if (offset.y > 0.0) offset.y += stormGrowth(p) * offset.y * offset.y / (offset.y + 1.0);
          return offset;
        }

        void main() {
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          vCorner = position.xy;
          vField = vec2(0.0);
          vLook = vec4(0.0);
          vEdge = 0.1;
          vLight = vec3(0.0);

          float life = mix(${float(driftLook.life[0])}, ${float(driftLook.life[1])}, aMore.x);
          float turns = uDriftTime / life + aSeed.w;
          float age = fract(turns);
          float t = age * life;
          vec2 again = fract(aSeed.xy + mod(floor(turns), 1024.0) * vec2(0.7548777, 0.5698403));
          vec2 p0 = uDriftCentre + mod(again * ${float(driftLook.side)} - uDriftCentre + ${float(driftLook.side / 2)}, ${float(driftLook.side)}) - ${float(driftLook.side / 2)};
          // Up the nearest crest: Newton's steps to the height's maximum down the wind.
          for (int i = 0; i < 5; i++) {
            vec3 rise = stormRise(p0, t);
            float stride = rise.z < -1e-3 ? clamp(-rise.y / rise.z, -14.0, 14.0) : 14.0 * sign(rise.y);
            p0 += wind * stride;
          }
          p0 += wind * (4.0 * aSeed.z - 2.5);
          vec3 born = seaThen(p0, t);
          float torn = smoothstep(${float(driftLook.torn[0])}, ${float(driftLook.torn[1])}, born.y);
          // Gusts tear one stretch of a crest and leave the next.
          torn *= smoothstep(-0.2, 0.2, gradientNoise(p0 * 0.07 + 0.05 * (uDriftTime - t)).x);
          if (aMore.y >= uDriftShare * torn) return;

          vec3 speed = vec3(0.0, 0.8 + 6.5 * aMore.z * aMore.z, 0.0);
          speed.xz = wind * mix(${float(driftLook.gust[0])}, ${float(driftLook.gust[1])}, aSeed.z);
          vec3 p = vec3(p0.x + born.x, uDriftLevel + born.y - 0.15, p0.y + born.z) + speed * t - vec3(0.0, 2.6 * t * t, 0.0);
          vec3 moving = speed - vec3(0.0, 5.2 * t, 0.0);

          vec3 toEye = cameraPosition - p;
          float distance = max(length(toEye), 1e-3);
          vec3 view = toEye / distance;
          vec3 flat_ = moving - dot(moving, view) * view;
          float pace = length(flat_);
          vec3 along = pace > 1e-3 ? flat_ / pace : normalize(cross(vec3(0.0, 1.0, 0.0), view));
          vec3 across = cross(view, along);
          bool body = aMore.w < 0.35;
          float wide = body ? (0.14 + 0.24 * aMore.x) * (0.5 + 0.9 * age) : 0.014 + 0.03 * aMore.x * aMore.x;
          float metre = projectionMatrix[1][1] * 0.5 * uDriftPixels / distance;
          float drawn = max(wide, 0.6 / metre);
          float length_ = drawn * (body ? 2.2 : 1.5) + (body ? 0.04 : 0.032) * pace;
          p += along * position.x * length_ + across * position.y * drawn;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);

          float tile = floor(aSeed.w * ${float(sprayTiles[0] * sprayTiles[1])});
          vField = (vec2(mod(tile, ${float(sprayTiles[0])}), floor(tile / ${float(sprayTiles[0])})) + position.xy * 0.5 + 0.5) / vec2(${float(sprayTiles[0])}, ${float(sprayTiles[1])});
          float cover = (body ? 0.55 : 0.9) * smoothstep(0.0, 0.12, age) * min(wide / drawn, 1.0) * smoothstep(18.0, 60.0, distance);
          vEdge = body ? 0.24 : 0.1;
          vLook = vec4(max(mix(0.25, 1.05, age), vEdge + 0.02), cover, (body ? smoothstep(0.7, 1.4, drawn * metre) : 0.0), 1.0 - smoothstep(0.5, 1.0, age));
          // Thin water lets the night's blue through, or a veil of it over the dark sea reads brown.
          vec3 light = sprayLight(p, 0.7 + 0.3 * aSeed.x) * (body ? vec3(0.74, 0.93, 1.05) : vec3(0.88, 0.98, 1.03));
          vLight = applyFog(light, p);
        }
      `,
      fragmentShader: sprayFragment,
      transparent: true,
      depthWrite: false,
    });
  }
}

extend({ SpindriftMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    spindriftMaterial: ThreeElement<typeof SpindriftMaterial>;
  }
}

/** Mounted from the start, so its program compiles with the rest, and drawn only while the storm's foam lies on the sea. */
export function Spindrift() {
  const [geometry] = useState(createDrift);
  const mesh = useRef<Mesh<InstancedBufferGeometry>>(null);
  const weather = useRef(createStorm());
  const size = useRef(new Vector2());
  const gl = useThree((state) => state.gl);

  useFrame((state) => {
    const drift = mesh.current;
    if (!drift) return;
    const { position } = store.story;
    const storm = stormAt(position, weather.current);
    const tier = tiers[store.tier];
    const count = Math.round(threadCount * tier.particles);
    drift.visible = count > 0 && storm.foam > 0 && storm.sea > 0;
    if (!drift.visible) return;
    drift.geometry.instanceCount = count;
    const u = driftUniforms;
    wavePhases(store.clock.time, u.uSeaPhase.value);
    stormPhases(waveTime(), u.uStormPhase.value);
    u.uSeaWaves.value = tier.waves;
    u.uSeaAmplitude.value = seaState(position);
    u.uStormSea.value = storm.sea;
    u.uDriftLevel.value = tideHeight(store.tide);
    u.uDriftTime.value = waveTime();
    u.uDriftShare.value = storm.foam;
    const { x, z } = state.camera.position;
    const away = Math.max(Math.hypot(x, z), 1);
    // Holdfast's camera looks at the tower's axis.
    u.uDriftCentre.value.set(x - (x / away) * driftLook.before, z - (z / away) * driftLook.before);
    u.uDriftPixels.value = gl.getDrawingBufferSize(size.current).y;
  });

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={glassRenderOrder.glazing + 5}>
      <spindriftMaterial />
    </mesh>
  );
}
