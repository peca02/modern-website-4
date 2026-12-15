"use client";

import { useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { DoubleSide, MeshDepthMaterial, MeshStandardMaterial, type IUniform } from "three";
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
import { bareIronColour, ironColour, ironGlsl, ironRoughness } from "@/scene/tower/iron";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";
import { shaftLightGlsl, shaftLightUniforms } from "@/scene/tower/shaftLight";
import { createShaftIron } from "@/scene/tower/shaftIronGeometry";

/**
 * The shaft's cast iron (scene/tower/shaftIronGeometry.ts): the stair, the floors' beams and the weight tube, painted
 * like the crane. Each part arrives from the story position in the vertex shader (scene/direction.ts ironArrival),
 * so it plays backwards exactly. The section cuts the iron; it is thin, so it is drawn from both sides and takes no
 * cap, and the tube's inside, seen through the cut, is shaded as a hollow. Inside the bore it takes the sky's light
 * as the stones do (scene/tower/shaftLight.ts).
 */

const ironUniforms = {
  uStory: { value: 0 },
} satisfies Record<string, IUniform>;

const vertexShader = /* glsl */ `
  attribute vec2 aIron;
  uniform float uStory;
  varying vec3 vIronWorld;
  varying vec2 vIronLook;
  void main() {
    float t = clamp((uStory - aIron.x) / max(aIron.y - aIron.x, 1e-5), 0.0, 1.0);
    float rest = 1.0 - t;
    vec3 world = position + vec3(0.0, ${float(ironArrival.drop)} * rest * rest * rest, 0.0);
    // Before its window a part is gathered into a point under the reef, where it draws nothing.
    if (uStory < aIron.x) world = vec3(0.0, -50.0, 0.0);
    csm_Position = world;
    float glint = uStory >= aIron.y ? exp(-(uStory - aIron.y) / ${float(ironArrival.glintDecay)}) : 0.0;
    vIronLook = vec2(smoothstep(0.0, ${float(ironArrival.showShare)}, t), glint);
    vIronWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${contactGlsl}
  ${shaftLightGlsl}
  ${ironGlsl}
  ${screenDoorGlsl}
  varying vec3 vIronWorld;
  varying vec2 vIronLook;
  float ironSunlit;
  float ironSkyOpen;
  vec3 ironBounce;
  void main() {
    {
      if (screenDoorHidden(vIronLook.x)) discard;
      vec3 p = vIronWorld;
      float facing = gl_FrontFacing ? 1.0 : -1.0;
      vec3 n = facing * inverseTransformDirection(normalize(vNormal), viewMatrix);
      ironSkyOpen = shaftSkyOpen(p, n);
      ironBounce = shaftBounce(ironSkyOpen);
      // A back face shows only where the section has opened the iron: the inside of the tube, a hollow of bare iron
      // whose walls hide half of what the cut lets in.
      vec3 base = diffuse;
      if (!gl_FrontFacing) {
        base = vec3(${float(bareIronColour.r)}, ${float(bareIronColour.g)}, ${float(bareIronColour.b)});
        ironSkyOpen *= 0.5;
        ironBounce *= 0.5;
      }
      ironSunlit = inShaft(p) ? towerSunlight(p) : 1.0;
      csm_DiffuseColor = vec4(ironPaint(base, p), 1.0);
      // A part glints once as it is set: on at once, dying away.
      csm_Emissive = uSunLight * (0.015 * vIronLook.y);
    }
  }
`;

class ShaftIronMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...ironUniforms, ...sectionUniforms, ...sunShadowUniforms, ...shaftLightUniforms },
      patchMap: sectionPatchMap(skyPatchMap("vIronWorld", "ironSunlit", "ironSkyOpen", "ironBounce")),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      side: DoubleSide,
      color: ironColour,
      roughness: ironRoughness,
      metalness: 0,
      dithering: true,
    });
  }
}

/** The iron in the sun's shadow map: moved by the same vertex shader and fading in by the same screen-door. */
class ShaftIronDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor() {
    super({
      baseMaterial: MeshDepthMaterial,
      vertexShader,
      fragmentShader: /* glsl */ `
        ${screenDoorGlsl}
        varying vec2 vIronLook;
        void main() {
          if (screenDoorHidden(vIronLook.x)) discard;
        }
      `,
      uniforms: { ...ironUniforms, ...sectionUniforms },
      patchMap: sectionPatchMap(),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      side: DoubleSide,
    });
  }
}

extend({ ShaftIronMaterial, ShaftIronDepthMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    shaftIronMaterial: ThreeElement<typeof ShaftIronMaterial>;
    shaftIronDepthMaterial: ThreeElement<typeof ShaftIronDepthMaterial>;
  }
}

/** The stair, the beams and the weight tube, arriving with the courses that hold them. */
export function ShaftIron() {
  const [geometry] = useState(createShaftIron);

  useFrame(() => {
    ironUniforms.uStory.value = store.story.position;
  });

  return (
    <mesh geometry={geometry} frustumCulled={false} castShadow receiveShadow>
      <shaftIronMaterial />
      <shaftIronDepthMaterial attach="customDepthMaterial" />
    </mesh>
  );
}
