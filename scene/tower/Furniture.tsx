"use client";

import { useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { MeshDepthMaterial, MeshStandardMaterial, type IUniform } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { store } from "@/lib/store";
import { ironArrival } from "@/scene/direction";
import { sectionPatchMap, sectionPlanes, sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { handLampUniforms } from "@/scene/handLamp";
import { lampUniforms } from "@/scene/lantern/lampLight";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";
import { createFurniture } from "@/scene/tower/furnitureGeometry";
import { ironColour, ironGlsl, ironRoughness } from "@/scene/tower/iron";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";
import { shaftLightGlsl, shaftLightUniforms } from "@/scene/tower/shaftLight";
import { woodColour, woodGlsl, woodRoughness } from "@/scene/tower/wood";

/**
 * The rooms' furniture (scene/tower/furnitureGeometry.ts), in the rooms' wood and the works' iron, furnished in
 * Rooms. Each item arrives as the shaft's iron does (scene/direction.ts ironArrival: the screen-door, a short drop on
 * the set curve, a glint), from the story position in the vertex shader. Nothing stands near the section plane, so the
 * plane takes the cut half's items whole and cuts none: the solids are closed and drawn from their front. Inside the
 * bore they take the sky's light as the stones do (scene/tower/shaftLight.ts).
 */

const furnitureUniforms = {
  uStory: { value: 0 },
} satisfies Record<string, IUniform>;

const vertexShader = /* glsl */ `
  attribute vec4 aItem;
  attribute vec2 aGrain;
  uniform float uStory;
  varying vec3 vItemWorld;
  varying vec4 vItemLook;
  varying vec2 vItemGrain;
  void main() {
    float t = clamp((uStory - aItem.x) / max(aItem.y - aItem.x, 1e-5), 0.0, 1.0);
    float rest = 1.0 - t;
    vec3 world = position + vec3(0.0, ${float(ironArrival.drop)} * rest * rest * rest, 0.0);
    // Before its window an item is gathered into a point under the reef, where it draws nothing.
    if (uStory < aItem.x) world = vec3(0.0, -50.0, 0.0);
    csm_Position = world;
    float glint = uStory >= aItem.y ? exp(-(uStory - aItem.y) / ${float(ironArrival.glintDecay)}) : 0.0;
    vItemLook = vec4(smoothstep(0.0, ${float(ironArrival.showShare)}, t), glint, aItem.z, aItem.w);
    vItemGrain = aGrain;
    vItemWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${contactGlsl}
  ${shaftLightGlsl}
  ${woodGlsl}
  ${screenDoorGlsl}
  ${ironGlsl}
  varying vec3 vItemWorld;
  varying vec4 vItemLook;
  varying vec2 vItemGrain;
  float itemSunlit;
  float itemSkyOpen;
  vec3 itemBounce;
  void main() {
    {
      if (screenDoorHidden(vItemLook.x)) discard;
      vec3 p = vItemWorld;
      bool iron = vItemLook.w > 0.5;
      float footprint = max(length(fwidth(p)), 1e-4);
      vec3 albedo = iron
        ? ironPaint(vec3(${float(ironColour.r)}, ${float(ironColour.g)}, ${float(ironColour.b)}), p)
        : woodGrain(diffuse, vItemGrain.x, vItemGrain.y, vItemLook.z, footprint);
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      itemSkyOpen = shaftSkyOpen(p, n);
      itemBounce = shaftBounce(itemSkyOpen);
      itemSunlit = inShaft(p) ? towerSunlight(p) : 1.0;
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = iron ? ${float(ironRoughness)} : ${float(woodRoughness)};
      // An item glints once as it is set: on at once, dying away.
      csm_Emissive = uSunLight * vItemLook.y * (iron ? vec3(0.015) : 0.03 * albedo);
    }
  }
`;

class FurnitureMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...furnitureUniforms, ...sectionUniforms, ...sunShadowUniforms, ...shaftLightUniforms },
      patchMap: sectionPatchMap(skyPatchMap("vItemWorld", "itemSunlit", "itemSkyOpen", "itemBounce")),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      color: woodColour,
      roughness: woodRoughness,
      metalness: 0,
      dithering: true,
    });
  }
}

/** The furniture in the sun's shadow map: moved by the same vertex shader and fading in by the same screen-door. */
class FurnitureDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor() {
    super({
      baseMaterial: MeshDepthMaterial,
      vertexShader,
      fragmentShader: /* glsl */ `
        ${screenDoorGlsl}
        varying vec4 vItemLook;
        void main() {
          if (screenDoorHidden(vItemLook.x)) discard;
        }
      `,
      uniforms: { ...furnitureUniforms, ...sectionUniforms },
      patchMap: sectionPatchMap(),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
    });
  }
}

extend({ FurnitureMaterial, FurnitureDepthMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    furnitureMaterial: ThreeElement<typeof FurnitureMaterial>;
    furnitureDepthMaterial: ThreeElement<typeof FurnitureDepthMaterial>;
  }
}

/** The furniture of the eight storeys, item by item in Rooms. */
export function Furniture() {
  const [geometry] = useState(createFurniture);

  useFrame(() => {
    furnitureUniforms.uStory.value = store.story.position;
  });

  return (
    <mesh geometry={geometry} frustumCulled={false} castShadow receiveShadow>
      <furnitureMaterial />
      <furnitureDepthMaterial attach="customDepthMaterial" />
    </mesh>
  );
}
