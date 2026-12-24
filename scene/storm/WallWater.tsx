"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, ShaderMaterial, type Mesh } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { cornice } from "@/lib/lighthouse/lantern";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { breakCount, strikeToFace, stormWind } from "@/lib/lighthouse/storm";
import { towerRadius } from "@/lib/lighthouse/tower";
import { chainExpandGlsl, chainOverGlsl } from "@/scene/chain";
import { beamsGlsl, beamsUniforms } from "@/scene/lantern/beams";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { breakUniforms } from "@/scene/storm/breaks";
import { sprayLightGlsl } from "@/scene/storm/sprayLight";

/**
 * The water a break sends up the tower's struck side (docs/ART_DIRECTION.md, Signature moments 7): a torn white sheet
 * that climbs the masonry behind the spray, hangs a moment and runs back down in threads until the next wave. A skin
 * a hand's breadth outside the tower's outline (lib/lighthouse/tower.ts towerRadius), each point a function of the seconds
 * since the breaks (scene/storm/breaks.ts), so it runs backwards with the storm. Metres and seconds.
 */
const wallLook = {
  /** The skin stands this far off the masonry, and reaches this far round it either side of the wind (radians). */
  off: 0.09,
  reach: 1.9,
  /** Seconds the sheet climbs, the share of a jet's height it reaches, and how long it and its last threads stay. */
  climbs: 2.2,
  height: 0.6,
  sheet: 0.9,
  threads: 4,
  /** The threads run down this fast. */
  runs: 6,
  /** The longest anything of it shows. */
  life: 16,
} as const;

const foot = 2;
const columns = 56;
const rows = 36;

/** The skin, its places round the tower and up it in `uv` (radians from the way the wind comes, metres above datum). */
function createSkin(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const places: number[] = [];
  const index: number[] = [];
  const against = Math.atan2(-stormWind.z, -stormWind.x);
  for (let i = 0; i <= rows; i += 1) {
    const y = foot + ((cornice.bottom - foot) * i) / rows;
    for (let j = 0; j <= columns; j += 1) {
      const angle = wallLook.reach * ((2 * j) / columns - 1);
      const x = Math.cos(against + angle);
      const z = Math.sin(against + angle);
      const r = towerRadius(y) + wallLook.off;
      positions.push(x * r, y, z * r);
      normals.push(x, 0, z);
      places.push(angle, y);
      if (i === rows || j === columns) continue;
      const a = i * (columns + 1) + j;
      index.push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(places, 2));
  geometry.setIndex(index);
  return geometry;
}

class WallWaterMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { ...atmosphere, ...beamsUniforms, ...breakUniforms },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec3 vOut;
        varying vec2 vPlace;
        void main() {
          vWorld = position;
          vOut = normal;
          vPlace = uv;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${noiseGlsl}
        ${skyGlsl}
        ${beamsGlsl}
        ${sprayLightGlsl}
        ${chainExpandGlsl}
        ${chainOverGlsl}
        uniform vec4 uBreaks[${breakCount}];
        uniform float uBreakTops[${breakCount}];
        varying vec3 vWorld;
        varying vec3 vOut;
        varying vec2 vPlace;
        void main() {
          float angle = vPlace.x;
          float y = vPlace.y;
          float round_ = angle * ${float(towerRadius(12))};
          float side = 1.0 - smoothstep(${float(wallLook.reach * 0.55)}, ${float(wallLook.reach * 0.98)}, abs(angle));
          float cover = 0.0;
          for (int k = 0; k < ${breakCount}; k++) {
            vec4 struck = uBreaks[k];
            float t = struck.x - ${float(strikeToFace)};
            if (struck.z <= 0.0 || side <= 0.0 || t <= 0.0 || t > ${float(wallLook.life)}) continue;
            float own = 60.0 * struck.w;
            // How high the sheet climbs here: ragged along the wall, less round to the sides.
            float ragged = 1.0 + 0.55 * gradientNoise(vec2(round_ * 0.28, own)).x + 0.3 * gradientNoise(vec2(round_ * 0.9, own + 7.0)).x;
            float reach = ${float(wallLook.height)} * struck.y * struck.y / 24.0 * ragged * (1.0 - 0.22 * angle * angle);
            float rise = 1.0 - min(t / ${float(wallLook.climbs)}, 1.0);
            float climbed = reach * (1.0 - rise * rise);
            float ran = ${float(wallLook.runs)} * max(t - ${float(wallLook.climbs)}, 0.0);
            // The water carries its pattern up and then down with it.
            float along = y - uBreakTops[k] - climbed + ran;
            float broad = gradientNoise(vec2(round_ * 0.8, along * 0.13 + own)).x;
            float threads = gradientNoise(vec2(round_ * 2.6 + 0.8 * broad, along * 0.3 - own)).x;
            float below = 1.0 - smoothstep(-6.0, 0.0, y - uBreakTops[k] - climbed);
            float late = max(t - ${float(wallLook.climbs)}, 0.0);
            float sheet = exp(-late / ${float(wallLook.sheet)});
            float amount = below * max(0.9 * sheet, 0.68 * exp(-late / ${float(wallLook.threads)})) * struck.z;
            float fine = gradientNoise(vec2(round_ * 6.3, along * 0.8 + own)).x;
            cover = max(cover, min(1.4 * amount, 0.9) * smoothstep(1.02 - amount, mix(1.25, 1.6, sheet) - amount, 0.5 + 0.55 * broad + 0.7 * threads + 0.45 * fine));
          }
          cover *= side;
          if (cover < 0.01) discard;
          float shade = 0.3 + 0.75 * max(dot(vOut, uSunDirection), 0.0);
          vec3 colour = applyFog(sprayLight(vWorld, shade), vWorld);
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

extend({ WallWaterMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    wallWaterMaterial: ThreeElement<typeof WallWaterMaterial>;
  }
}

/** Mounted from the start, so its program compiles with the rest, and drawn only while a break's water is on the wall. */
export function WallWater() {
  const [geometry] = useState(createSkin);
  const mesh = useRef<Mesh>(null);

  useFrame(() => {
    if (mesh.current) mesh.current.visible = breakUniforms.uBreaks.value.some((entry) => entry.z > 0 && entry.x < wallLook.life);
  });

  return (
    <mesh ref={mesh} geometry={geometry} renderOrder={glassRenderOrder.glazing + 3}>
      <wallWaterMaterial />
    </mesh>
  );
}
