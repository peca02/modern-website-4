"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { MeshStandardMaterial, Vector3, type IUniform, type Mesh } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { build } from "@/lib/beats";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { reefGlsl } from "@/lib/lighthouse/reef";
import { bed } from "@/lib/lighthouse/tower";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { lerp } from "@/lib/track";
import { drawAfterTower } from "@/scene/drawOrder";
import { bedCut, bedCutEnd } from "@/scene/direction";
import { bedRock, createBedFloor, createBedWall } from "@/scene/reef/bedMesh";
import { rockGlsl, rockPatchMap, rockWater } from "@/scene/reef/rock";
import { sectionPatchMap, sectionPlanes, sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { handLampUniforms } from "@/scene/handLamp";
import { lampUniforms } from "@/scene/lantern/lampLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";

/** The cut starts this far above the highest rock found inside the circle, so no rock pokes through before it. */
const cutMargin = 0.05;
/**
 * The wall's top stands this far above the rock around it. The reef drops its rock inside the circle per pixel, so
 * in the pixels on the rim it also drops the samples just outside, which would show the sky through the rim; the lip
 * covers them and is too low to see.
 */
const lip = 0.02;

/**
 * The cut's level in metres above datum, which the reef reads too (it drops its rock above the level inside the
 * circle), and the water on the cut faces, which were dry inside the rock until the cut.
 */
export const bedState = {
  uBedLevel: { value: bedRock.top + cutMargin },
  uBedWater: { value: new Vector3() },
} satisfies Record<string, IUniform>;

const vertexShader = /* glsl */ `
  attribute float rim;
  attribute float lift;
  uniform float uBedLevel;
  varying vec3 vBedWorld;
  varying float vBedOcclusion;
  void main() {
    float y = mix(uBedLevel, max(rim + ${float(lip)}, uBedLevel), lift);
    csm_Position = vec3(position.x, y, position.z);
    vBedWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
    // The wall hides some of the sky from the floor near it and from its own foot.
    float wall = max(${float(bedRock.mean)} - uBedLevel, 0.0);
    float toWall = max(${float(bed.radius)} - length(position.xz), 0.0);
    vBedOcclusion = normal.y > 0.5 ? 1.0 - 0.5 * wall / (wall + toWall + 0.3) : mix(0.72, 1.0, lift);
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${reefGlsl}
  ${skyGlsl}
  ${contactGlsl}
  ${rockGlsl}
  uniform vec3 uBedWater;
  uniform float uBedLevel;
  varying vec3 vBedWorld;
  varying float vBedOcclusion;
  void main() {
    {
      vec3 p = vBedWorld;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      // The floor covers only rock the cut has removed; where the reef lies lower, its own surface shows.
      if (n.y > 0.5 && reefHeight(p.xz) < uBedLevel - 0.02) discard;
      float footprint = max(length(fwidth(p)), 1e-4);
      vec3 albedo;
      float surfaceRoughness;
      vec3 bumped;
      float canopy;
      rockSurface(p, n, footprint, 1.0, uBedWater, 1.0, diffuse, albedo, surfaceRoughness, bumped, canopy);
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = surfaceRoughness;
      csm_FragNormal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
    }
  }
`;

/** Freshly cut gneiss: the reef's rock without weed or stain, flatter and paler, its bedding plain on the faces. */
class BedMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...bedState, ...sectionUniforms, ...sunShadowUniforms },
      patchMap: sectionPatchMap(rockPatchMap("vBedWorld", "vBedOcclusion", "0.0", "towerSunlight(vBedWorld)")),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      color: palette.granite,
      roughness: 0.84,
      metalness: 0,
      dithering: true,
    });
  }
}

extend({ BedMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    bedMaterial: ThreeElement<typeof BedMaterial>;
  }
}

/** The bed: a level cut into the reef's top that deepens to the floor the first course is laid on. */
export function Bed() {
  const [floor] = useState(createBedFloor);
  const [wall] = useState(createBedWall);
  const floorMesh = useRef<Mesh>(null);
  const wallMesh = useRef<Mesh>(null);

  useFrame(() => {
    const position = store.story.position;
    const cut = bedCut(position);
    bedState.uBedLevel.value = lerp(bedRock.top + cutMargin, bed.floor, cut);
    rockWater(position, store.tide, bedCutEnd, bedState.uBedWater.value);
    // Nothing to draw before the cut starts; the first course covers the floor once it is laid.
    if (floorMesh.current) floorMesh.current.visible = cut > 0 && position < (build.firstCourse.span[1] ?? 0);
    if (wallMesh.current) wallMesh.current.visible = cut > 0;
  });

  return (
    <>
      <mesh ref={floorMesh} geometry={floor} renderOrder={drawAfterTower("reef")} receiveShadow>
        <bedMaterial />
      </mesh>
      <mesh ref={wallMesh} geometry={wall} renderOrder={drawAfterTower("reef")} receiveShadow>
        <bedMaterial />
      </mesh>
    </>
  );
}
