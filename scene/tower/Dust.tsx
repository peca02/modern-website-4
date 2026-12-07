"use client";

import { useRef, useState } from "react";
import { extend, useFrame, useThree, type ThreeElement } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, ShaderMaterial, Vector2, Vector3, type IUniform, type Points } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { closingStone, ringStoneOutline, stonePoint, type Vec3 } from "@/lib/lighthouse/tower";
import { mixOklab, rgbOf, srgbToLinear } from "@/lib/palette";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { closingSet } from "@/scene/direction";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";

/**
 * The puff of granite dust when the closing stone drops into its seat: stateless particles computed in the vertex
 * shader from the seconds since it was set (store.interaction.stoneSetAt), blown out of the joints around its top and
 * along its bed, slowed by the air, spreading and settling. Lit by the sun and the sky and seen through the fog. None
 * with reduced motion; the tier sets how many.
 */

const particleCount = 260;

/** Pale stone dust: granite lightened toward the fog, linear for the shader. */
const dustAlbedo = mixOklab(rgbOf("granite"), rgbOf("seaFog"), 0.55).map(srgbToLinear);

const dustUniforms = {
  uDustAge: { value: -1 },
  uBufferHeight: { value: 1 },
  uDustAlbedo: { value: new Vector3(dustAlbedo[0], dustAlbedo[1], dustAlbedo[2]) },
} satisfies Record<string, IUniform>;

/** A small deterministic generator, so the puff is the same every time. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where the dust leaves the joints: the outline of the stone's top, and the bed joint along its outer face. */
function createDust(): BufferGeometry {
  const random = generator(7);
  const outline = ringStoneOutline(12, true);
  const top = outline.map((point) => stonePoint(closingStone, point, 1, { x: 0, y: 0, z: 0 }));
  const face = outline.filter((point) => point.v > 0.99).map((point) => stonePoint(closingStone, point, 0, { x: 0, y: 0, z: 0 }));
  const centre = stonePoint(closingStone, { u: 0.5, da: 0, v: 0.5, dr: 0 }, 1, { x: 0, y: 0, z: 0 });
  const lengths = (path: readonly Vec3[], closed: boolean) => {
    const list: number[] = [];
    const count = closed ? path.length : path.length - 1;
    for (let i = 0; i < count; i += 1) {
      const a = path[i];
      const b = path[(i + 1) % path.length];
      list.push(a && b ? Math.hypot(b.x - a.x, b.z - a.z) : 0);
    }
    return list;
  };
  const pick = (path: readonly Vec3[], closed: boolean, out: Vec3) => {
    const segments = lengths(path, closed);
    let along = random() * segments.reduce((sum, length) => sum + length, 0);
    let i = 0;
    while (i < segments.length - 1 && along > (segments[i] ?? 0)) along -= segments[i++] ?? 0;
    const a = path[i];
    const b = path[(i + 1) % path.length];
    if (!a || !b) return out;
    const t = (segments[i] ?? 0) > 0 ? along / (segments[i] ?? 1) : 0;
    out.x = a.x + (b.x - a.x) * t;
    out.y = a.y + (b.y - a.y) * t;
    out.z = a.z + (b.z - a.z) * t;
    return out;
  };

  const positions = new Float32Array(particleCount * 3);
  const directions = new Float32Array(particleCount * 3);
  const seeds = new Float32Array(particleCount * 4);
  const origin: Vec3 = { x: 0, y: 0, z: 0 };
  const direction = new Vector3();
  for (let i = 0; i < particleCount; i += 1) {
    const fromFace = random() < 0.3;
    pick(fromFace ? face : top, !fromFace, origin);
    const outX = origin.x - (fromFace ? 0 : centre.x);
    const outZ = origin.z - (fromFace ? 0 : centre.z);
    const outLength = Math.hypot(outX, outZ) || 1;
    const rise = fromFace ? 0.15 + 0.3 * random() : 0.5 + 0.8 * random();
    const turn = (random() - 0.5) * 0.9;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    direction.set((outX * c - outZ * s) / outLength, rise, (outX * s + outZ * c) / outLength).normalize();
    positions.set([origin.x, origin.y + 0.01, origin.z], i * 3);
    directions.set([direction.x, direction.y, direction.z], i * 3);
    seeds.set([random(), random(), random(), random()], i * 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aDirection", new Float32BufferAttribute(directions, 3));
  geometry.setAttribute("aSeed", new Float32BufferAttribute(seeds, 4));
  return geometry;
}

class DustMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { ...atmosphere, ...dustUniforms },
      vertexShader: /* glsl */ `
        attribute vec3 aDirection;
        attribute vec4 aSeed;
        uniform float uDustAge;
        uniform float uBufferHeight;
        varying float vDustAlpha;
        varying vec3 vDustWorld;
        void main() {
          float life = ${float(closingSet.dustSeconds)} * (0.5 + 0.5 * aSeed.y);
          float t = uDustAge - 0.05 * aSeed.w;
          float age = max(t, 0.0);
          // Blown out of the joint and slowed by the air, then drifting up and downwind as it spreads.
          float drag = 0.22 + 0.15 * aSeed.w;
          float travel = (0.8 + 1.6 * aSeed.x) * drag * (1.0 - exp(-age / drag));
          vec3 world = position + aDirection * travel + vec3(0.1, 0.07, 0.04) * age;
          float size = 0.03 + 0.03 * aSeed.z + (0.2 + 0.22 * aSeed.z) * sqrt(age / life);
          float fade = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.3 * life, life, t));
          vDustAlpha = uDustAge >= 0.0 && t < life ? 0.42 * fade * (0.55 + 0.45 * aSeed.y) : 0.0;
          vec4 view = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = vDustAlpha > 0.0 ? size * projectionMatrix[1][1] * 0.5 * uBufferHeight / max(-view.z, 0.1) : 0.0;
          vDustWorld = world;
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${noiseGlsl}
        ${skyGlsl}
        uniform vec3 uDustAlbedo;
        varying float vDustAlpha;
        varying vec3 vDustWorld;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(c, c);
          if (r2 >= 1.0 || vDustAlpha <= 0.0) discard;
          float soft = (1.0 - r2) * (1.0 - r2);
          vec3 light = uSunLight * 0.5 + skyIrradiance(vec3(0.0, 1.0, 0.0)) * 0.8;
          vec3 colour = applyFog(uDustAlbedo * light * RECIPROCAL_PI, vDustWorld);
          gl_FragColor = vec4(colour, vDustAlpha * soft);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  }
}

extend({ DustMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    dustMaterial: ThreeElement<typeof DustMaterial>;
  }
}

/** The closing stone's puff of dust. Mounted visible so it is compiled with the rest; the first frame hides it. */
export function Dust() {
  const [geometry] = useState(createDust);
  const points = useRef<Points>(null);
  const size = useRef(new Vector2());
  const gl = useThree((state) => state.gl);

  useFrame(() => {
    const setAt = store.interaction.stoneSetAt;
    const age = store.clock.time - setAt;
    const live = store.motion === "full" && age >= 0 && age <= closingSet.dustSeconds;
    const count = Math.round(particleCount * tiers[store.tier].particles);
    const dust = points.current;
    if (!dust) return;
    dust.visible = live && count > 0;
    if (!dust.visible) return;
    dust.geometry.setDrawRange(0, count);
    dustUniforms.uDustAge.value = age;
    dustUniforms.uBufferHeight.value = gl.getDrawingBufferSize(size.current).y;
  });

  return (
    <points ref={points} geometry={geometry} frustumCulled={false} renderOrder={3}>
      <dustMaterial />
    </points>
  );
}
