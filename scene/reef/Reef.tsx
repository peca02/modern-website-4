"use client";

import { useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { MeshStandardMaterial, Vector3, type IUniform } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { reefGlsl } from "@/lib/lighthouse/reef";
import { bed } from "@/lib/lighthouse/tower";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { bedState } from "@/scene/reef/Bed";
import { createReefMesh } from "@/scene/reef/reefMesh";
import { rockGlsl, rockPatchMap, rockWater } from "@/scene/reef/rock";
import { sectionPlanes } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";

/** Still water, the wet line the tide left (scene/direction.ts) and the swell's reach above the water, in metres. */
const reef = {
  uReefWater: { value: new Vector3() },
} satisfies Record<string, IUniform>;

const vertexShader = /* glsl */ `
  ${noiseGlsl}
  ${reefGlsl}
  attribute float occlusion;
  varying vec3 vReefWorld;
  varying float vReefOcclusion;
  void main() {
    vec2 reefSlope;
    float reefY = reefHeight(position.xz, reefSlope);
    csm_Position = vec3(position.x, reefY, position.z);
    csm_Normal = normalize(vec3(-reefSlope.x, 1.0, -reefSlope.y));
    vReefWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
    vReefOcclusion = occlusion;
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${reefGlsl}
  ${skyGlsl}
  ${rockGlsl}
  uniform vec3 uReefWater;
  uniform float uBedLevel;
  varying vec3 vReefWorld;
  varying float vReefOcclusion;
  float reefCanopy;
  void main() {
    {
      vec3 p = vReefWorld;
      // Inside the bed's circle the rock above the cut is gone; the bed's floor and wall stand in its place.
      if (p.y > uBedLevel && dot(p.xz, p.xz) < ${float(bed.radius * bed.radius)}) discard;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      float footprint = max(length(fwidth(p)), 1e-4);
      vec3 albedo;
      float surfaceRoughness;
      vec3 bumped;
      rockSurface(p, n, footprint, vReefOcclusion, uReefWater, 0.0, diffuse, albedo, surfaceRoughness, bumped, reefCanopy);
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = surfaceRoughness;
      csm_FragNormal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
    }
  }
`;

const patchMap = rockPatchMap("vReefWorld", "vReefOcclusion", "reefCanopy");

/**
 * Wet granite: palette granite with grain, darker and glossier below high water and where the tide has just left,
 * under a band of weed below mean sea level.
 */
class ReefMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { ...atmosphere, ...reef, uBedLevel: bedState.uBedLevel },
      patchMap,
      clippingPlanes: sectionPlanes,
      color: palette.granite,
      roughness: 0.84,
      metalness: 0,
      dithering: true,
    });
  }
}

extend({ ReefMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    reefMaterial: ThreeElement<typeof ReefMaterial>;
  }
}

/** The Anvil: the reef's height field as rock, wet where the tide has just been. */
export function Reef() {
  const [geometry] = useState(createReefMesh);

  useFrame(() => {
    const position = store.story.position;
    rockWater(position, store.tide, -Infinity, reef.uReefWater.value);
  });

  return (
    <mesh geometry={geometry}>
      <reefMaterial />
    </mesh>
  );
}
