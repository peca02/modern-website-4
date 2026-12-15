"use client";

import { useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { DoubleSide, MeshDepthMaterial, MeshStandardMaterial, type IUniform } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { boardLayout } from "@/lib/lighthouse/rooms";
import { sectionAlong } from "@/lib/lighthouse/tower";
import { store } from "@/lib/store";
import { ironArrival } from "@/scene/direction";
import { sectionPatchMap, sectionPlanes, sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { handLampUniforms } from "@/scene/handLamp";
import { lampUniforms } from "@/scene/lantern/lampLight";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";
import { createFloors } from "@/scene/tower/floorGeometry";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";
import { shaftLightGlsl, shaftLightUniforms } from "@/scene/tower/shaftLight";
import { endGrainRoughness, endGrainShade, woodColour, woodGlsl, woodRoughness } from "@/scene/tower/wood";

/**
 * The floors' boards (scene/tower/floorGeometry.ts), laid in Rooms. Each board arrives as the shaft's iron does
 * (scene/direction.ts ironArrival: the screen-door, a short drop on the set curve, a glint), from the story position in
 * the vertex shader, so the laying plays backwards exactly. The section cuts the boards without a cap: they are drawn
 * from both sides, and their back faces, seen only where the plane has opened a board, are shaded as its cut end
 * grain, facing out of the cut. Inside the bore they take the sky's light as the stones do (scene/tower/shaftLight.ts).
 */

const floorUniforms = {
  uStory: { value: 0 },
} satisfies Record<string, IUniform>;

const [grainX, grainZ] = boardLayout.direction;
const [acrossX, acrossZ] = sectionAlong;

const vertexShader = /* glsl */ `
  attribute vec3 aBoard;
  uniform float uStory;
  varying vec3 vBoardWorld;
  varying vec3 vBoardLook;
  void main() {
    float t = clamp((uStory - aBoard.x) / max(aBoard.y - aBoard.x, 1e-5), 0.0, 1.0);
    float rest = 1.0 - t;
    vec3 world = position + vec3(0.0, ${float(ironArrival.drop)} * rest * rest * rest, 0.0);
    // Before its window a board is gathered into a point under the reef, where it draws nothing.
    if (uStory < aBoard.x) world = vec3(0.0, -50.0, 0.0);
    csm_Position = world;
    float glint = uStory >= aBoard.y ? exp(-(uStory - aBoard.y) / ${float(ironArrival.glintDecay)}) : 0.0;
    vBoardLook = vec3(smoothstep(0.0, ${float(ironArrival.showShare)}, t), glint, aBoard.z);
    vBoardWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${contactGlsl}
  ${shaftLightGlsl}
  ${woodGlsl}
  ${screenDoorGlsl}
  varying vec3 vBoardWorld;
  varying vec3 vBoardLook;
  float boardSunlit;
  float boardSkyOpen;
  vec3 boardBounce;
  void main() {
    {
      if (screenDoorHidden(vBoardLook.x)) discard;
      vec3 p = vBoardWorld;
      float footprint = max(length(fwidth(p)), 1e-4);
      float along = dot(p.xz, vec2(${float(grainX)}, ${float(grainZ)}));
      float across = dot(p.xz, vec2(${float(acrossX)}, ${float(acrossZ)})) + 0.7 * p.y;
      vec3 albedo = woodGrain(diffuse, along, across, vBoardLook.z, footprint);
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      float roughness = ${float(woodRoughness)};
      // A back face shows only where the section has opened a board: its cut end grain, facing out of the cut.
      if (!gl_FrontFacing) {
        n = vec3(uSection.x, 0.0, uSection.y);
        albedo *= ${float(endGrainShade)} * (0.94 + 0.12 * gradientNoise(vec2(across * 60.0, p.y * 90.0)).x);
        roughness = ${float(endGrainRoughness)};
        csm_FragNormal = normalize((viewMatrix * vec4(n, 0.0)).xyz);
      }
      boardSkyOpen = shaftSkyOpen(p, n);
      boardBounce = shaftBounce(boardSkyOpen);
      boardSunlit = inShaft(p) ? towerSunlight(p) : 1.0;
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = roughness;
      // A board glints once as it is set: on at once, dying away.
      csm_Emissive = uSunLight * (0.03 * vBoardLook.y) * albedo;
    }
  }
`;

class FloorMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...floorUniforms, ...sectionUniforms, ...sunShadowUniforms, ...shaftLightUniforms },
      patchMap: sectionPatchMap(skyPatchMap("vBoardWorld", "boardSunlit", "boardSkyOpen", "boardBounce")),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      side: DoubleSide,
      color: woodColour,
      roughness: woodRoughness,
      metalness: 0,
      dithering: true,
    });
  }
}

/** The boards in the sun's shadow map: moved by the same vertex shader and fading in by the same screen-door. */
class FloorDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor() {
    super({
      baseMaterial: MeshDepthMaterial,
      vertexShader,
      fragmentShader: /* glsl */ `
        ${screenDoorGlsl}
        varying vec3 vBoardLook;
        void main() {
          if (screenDoorHidden(vBoardLook.x)) discard;
        }
      `,
      uniforms: { ...floorUniforms, ...sectionUniforms },
      patchMap: sectionPatchMap(),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      side: DoubleSide,
    });
  }
}

extend({ FloorMaterial, FloorDepthMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    floorMaterial: ThreeElement<typeof FloorMaterial>;
    floorDepthMaterial: ThreeElement<typeof FloorDepthMaterial>;
  }
}

/** The boards of the seven floors above the entrance, laid floor by floor in Rooms. */
export function Floors() {
  const [geometry] = useState(createFloors);

  useFrame(() => {
    floorUniforms.uStory.value = store.story.position;
  });

  return (
    <mesh geometry={geometry} frustumCulled={false} castShadow receiveShadow>
      <floorMaterial />
      <floorDepthMaterial attach="customDepthMaterial" />
    </mesh>
  );
}
