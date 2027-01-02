"use client";

import { useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { FrontSide, MeshDepthMaterial, MeshStandardMaterial, Vector3, type IUniform } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { reefGlsl } from "@/lib/lighthouse/reef";
import { bed } from "@/lib/lighthouse/tower";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { drawOrder } from "@/scene/drawOrder";
import { bedState } from "@/scene/reef/Bed";
import { createReefMesh } from "@/scene/reef/reefMesh";
import { rockGlsl, rockPatchMap, rockWater } from "@/scene/reef/rock";
import { sectionPatchMap, sectionPlanes, sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { handLampUniforms } from "@/scene/handLamp";
import { lampUniforms } from "@/scene/lantern/lampLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";
import { trialUniforms } from "@/scene/trial";

/** Still water, the wet line the tide left (scene/direction.ts) and the swell's reach above the water, in metres. */
const reef = {
  uReefWater: { value: new Vector3() },
} satisfies Record<string, IUniform>;

const vertexShader = /* glsl */ `
  ${noiseGlsl}
  ${reefGlsl}
  attribute float occlusion;
  attribute vec3 aReef;
  uniform bool uBaked;
  varying vec3 vReefWorld;
  varying float vReefOcclusion;
  void main() {
    vec2 reefSlope;
    float reefY;
    if (uBaked) { reefY = aReef.x; reefSlope = aReef.yz; }
    else reefY = reefHeight(position.xz, reefSlope);
    csm_Position = vec3(position.x, reefY, position.z);
    csm_Normal = normalize(vec3(-reefSlope.x, 1.0, -reefSlope.y));
    vReefWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
    vReefOcclusion = occlusion;
  }
`;

/** Inside the bed's circle the rock above the cut is gone; the bed's floor and wall stand in its place. */
const bedHoleGlsl = /* glsl */ `
  bool reefCutAway(vec3 p, float bedLevel) {
    return p.y > bedLevel && dot(p.xz, p.xz) < ${float(bed.radius * bed.radius)};
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${reefGlsl}
  ${skyGlsl}
  ${contactGlsl}
  ${rockGlsl}
  ${bedHoleGlsl}
  uniform vec3 uReefWater;
  uniform float uBedLevel;
  uniform float uNeverLower;
  varying vec3 vReefWorld;
  varying float vReefOcclusion;
  float reefCanopy;
  void main() {
    {
      vec3 p = vReefWorld;
      if (p.y < uNeverLower) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
      if (reefCutAway(p, uBedLevel)) discard;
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

const patchMap = sectionPatchMap(rockPatchMap("vReefWorld", "vReefOcclusion", "reefCanopy", "towerSunlight(vReefWorld)"));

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
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...reef, ...sectionUniforms, ...sunShadowUniforms, uBedLevel: bedState.uBedLevel, ...trialUniforms },
      patchMap,
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      // A height field has no back faces toward the sun: its shadow is drawn from the faces that are lit.
      shadowSide: FrontSide,
      color: palette.granite,
      roughness: 0.84,
      metalness: 0,
      dithering: true,
    });
  }
}

/** The reef in the sun's shadow map: the same height field, without the rock the bed's cut has taken away. */
class ReefDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor() {
    super({
      baseMaterial: MeshDepthMaterial,
      vertexShader,
      fragmentShader: /* glsl */ `
        ${bedHoleGlsl}
        uniform float uBedLevel;
        varying vec3 vReefWorld;
        void main() {
          if (reefCutAway(vReefWorld, uBedLevel)) discard;
        }
      `,
      uniforms: { ...sectionUniforms, uBedLevel: bedState.uBedLevel, ...trialUniforms },
      patchMap: sectionPatchMap(),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      side: FrontSide,
    });
  }
}

extend({ ReefMaterial, ReefDepthMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    reefMaterial: ThreeElement<typeof ReefMaterial>;
    reefDepthMaterial: ThreeElement<typeof ReefDepthMaterial>;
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
    <mesh geometry={geometry} renderOrder={drawOrder.reef} castShadow receiveShadow>
      <reefMaterial />
      <reefDepthMaterial attach="customDepthMaterial" />
    </mesh>
  );
}
