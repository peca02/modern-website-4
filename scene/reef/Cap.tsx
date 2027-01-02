"use client";

import { useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, MeshStandardMaterial, Vector3, type IUniform } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { reefGlsl } from "@/lib/lighthouse/reef";
import { bed } from "@/lib/lighthouse/tower";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { drawOrder } from "@/scene/drawOrder";
import { bedState } from "@/scene/reef/Bed";
import { rockGlsl, rockPatchMap, rockWater } from "@/scene/reef/rock";
import { sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { handLampUniforms } from "@/scene/handLamp";
import { lampUniforms } from "@/scene/lantern/lampLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";
import { trialUniforms } from "@/scene/trial";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";

/**
 * The reef's face in the section. The reef is a height field without a closed volume, so instead of a stencil count
 * its cap is a strip in the plane whose top follows the rock: the vertex shader lifts each column to reefHeight
 * where the plane stands now, and inside the bed's circle to the cut's level, with a vertical step on the bed's wall.
 * Below it the strip reaches under the sea floor; the sea hides all of it below the water.
 */

/** Half the strip's length along the plane and its column spacing, metres. */
const reach = 45;
const spacing = 0.05;
/** The strip's foot, under the sea floor. */
const foot = -9.5;
/**
 * The top stands this far above the rock: the clipped reef drops its samples on the cut per pixel, and the lip covers
 * them (as on the bed's wall).
 */
const lip = 0.02;

/**
 * The bed's wall in the strip: the last column inside the circle stands on the wall's line and the first outside it
 * this close beyond, so the step reads as vertical without two columns sharing a line (a T-junction would crack).
 */
const wallStep = 0.002;

/** Columns along the plane (x is the position along it), each a foot and a top vertex; `inside` marks the bed's. */
function createCapStrip(): BufferGeometry {
  const stops: { along: number; inside: number }[] = [];
  const outsideFrom = bed.radius + wallStep;
  for (let along = -reach; along <= reach + 1e-9; along += spacing) {
    if (Math.abs(along) < outsideFrom) continue;
    stops.push({ along, inside: 0 });
  }
  const steps = Math.ceil((2 * bed.radius) / spacing);
  for (let k = 0; k <= steps; k += 1) stops.push({ along: -bed.radius + (2 * bed.radius * k) / steps, inside: 1 });
  stops.push({ along: -outsideFrom, inside: 0 }, { along: outsideFrom, inside: 0 });
  stops.sort((a, b) => a.along - b.along);

  const positions = new Float32Array(stops.length * 2 * 3);
  const lift = new Float32Array(stops.length * 2);
  const inside = new Float32Array(stops.length * 2);
  stops.forEach((stop, i) => {
    for (let k = 0; k < 2; k += 1) {
      positions[(2 * i + k) * 3] = stop.along;
      lift[2 * i + k] = k;
      inside[2 * i + k] = stop.inside;
    }
  });
  const indices: number[] = [];
  for (let i = 0; i + 1 < stops.length; i += 1) {
    const foot0 = 2 * i;
    const foot1 = 2 * (i + 1);
    indices.push(foot0, foot1, foot0 + 1, foot0 + 1, foot1, foot1 + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  // The shader sets the normal to the plane's; three needs the attribute, or it shades the strip flat.
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(stops.length * 2 * 3), 3));
  geometry.setAttribute("lift", new BufferAttribute(lift, 1));
  geometry.setAttribute("inside", new BufferAttribute(inside, 1));
  geometry.setIndex(indices);
  return geometry;
}

/** The water on the face: none soaks into a cut, so only still water and the swell's reach above it show. */
const cap = {
  uCapWater: { value: new Vector3() },
} satisfies Record<string, IUniform>;

const vertexShader = /* glsl */ `
  ${noiseGlsl}
  ${reefGlsl}
  attribute float lift;
  attribute float inside;
  uniform vec3 uSection;
  uniform float uBedLevel;
  varying vec3 vCapWorld;
  varying float vCapInside;
  void main() {
    vec2 along = vec2(uSection.y, -uSection.x);
    vec2 xz = uSection.xy * uSection.z + along * position.x;
    float rock = reefHeight(xz);
    float top = (inside > 0.5 ? min(rock, uBedLevel) : rock) + ${float(lip)};
    csm_Position = vec3(xz.x, mix(${float(foot)}, top, lift), xz.y);
    csm_Normal = vec3(uSection.x, 0.0, uSection.y);
    vCapWorld = csm_Position;
    vCapInside = inside;
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${reefGlsl}
  ${skyGlsl}
  ${contactGlsl}
  ${rockGlsl}
  ${screenDoorGlsl}
  uniform vec3 uCapWater;
  uniform float uNeverLower;
  varying vec3 vCapWorld;
  varying float vCapInside;
  void main() {
    {
      // While the tower closes the face shows only where the cut-away reef does not (the inverse of the section's
      // dissolve, scene/section.ts), so it vanishes behind the rock as the rock fades in.
      if (!screenDoorHidden(uSectionClosed)) discard;
      vec3 p = vCapWorld;
      if (p.y < uNeverLower) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      float footprint = max(length(fwidth(p)), 1e-4);
      vec3 albedo;
      float surfaceRoughness;
      vec3 bumped;
      float canopy;
      rockSurface(p, n, footprint, 1.0, uCapWater, 1.0, diffuse, albedo, surfaceRoughness, bumped, canopy);
      // Under the reef's own surface the tide's stain and the weather reach a hand's breadth into the rock; the bed's
      // floor is a fresh cut and has none.
      float below = reefHeight(p.xz) - p.y;
      float rind = (1.0 - step(0.5, vCapInside)) * (1.0 - smoothstep(0.02, 0.12, below));
      albedo *= mix(1.0, 0.62, rind);
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = surfaceRoughness;
      csm_FragNormal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
    }
  }
`;

/** The section through the reef: the gneiss cut clean, its bedding in bands, under a thin weathered rind. */
class CapMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...cap, ...sectionUniforms, ...sunShadowUniforms, uBedLevel: bedState.uBedLevel, ...trialUniforms },
      patchMap: rockPatchMap("vCapWorld", "1.0", "0.0", "towerSunlight(vCapWorld)"),
      color: palette.granite,
      roughness: 0.84,
      metalness: 0,
      dithering: true,
    });
  }
}

extend({ CapMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    capMaterial: ThreeElement<typeof CapMaterial>;
  }
}

/** The reef's cut face, standing in the section plane wherever it is. */
export function Cap() {
  const [geometry] = useState(createCapStrip);

  useFrame(() => {
    rockWater(store.story.position, store.tide, Infinity, cap.uCapWater.value);
  });

  return (
    <mesh geometry={geometry} renderOrder={drawOrder.reef} frustumCulled={false} receiveShadow>
      <capMaterial />
    </mesh>
  );
}
