"use client";

import { useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import {
  AlwaysStencilFunc,
  BackSide,
  DecrementWrapStencilOp,
  FrontSide,
  IncrementWrapStencilOp,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NormalBlending,
  ShaderMaterial,
  type IUniform,
  type Side,
} from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { joint } from "@/lib/lighthouse/tower";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { ironArrival } from "@/scene/direction";
import { createLantern, jointBits } from "@/scene/lantern/lanternGeometry";
import { lanternLightGlsl, lanternLightUniforms, updateLanternLight } from "@/scene/lantern/lanternLight";
import { metalGlsl } from "@/scene/lantern/metal";
import { graniteGlsl } from "@/scene/reef/rock";
import { sectionPlanes, sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";
import { ironGlsl } from "@/scene/tower/iron";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";
import { shaftLightGlsl, shaftLightUniforms } from "@/scene/tower/shaftLight";

/**
 * The top of the tower (scene/lantern/lanternGeometry.ts) in Lantern and lens: the deck and the gallery's cornice in
 * the stones' granite, cut by the section and capped with the courses (their stencil count; scene/tower/Courses.tsx);
 * the lantern's frame, the railing, the dome, the lens's frame, the pedestal, the clockwork and the lamp in their
 * metals, whole, since the plane never cuts the lantern or the lens; and the glazing and the lamp's chimney as a plain
 * glass shell reflecting the sky (phase 4b gives the glass its final look). Each part arrives as the shaft's iron does
 * (scene/direction.ts ironArrival: the screen-door, a short drop on the set curve, a glint), from the story position
 * in the vertex shader.
 */

const topUniforms = {
  uStory: { value: 0 },
} satisfies Record<string, IUniform>;

/** aPart: start, set, seed, and the metal's index or the granite's joint bits. */
const arrivalVertex = /* glsl */ `
  attribute vec4 aPart;
  uniform float uStory;
  varying vec3 vTopWorld;
  varying vec4 vTopLook;
  vec3 topArrive(vec3 position) {
    float t = clamp((uStory - aPart.x) / max(aPart.y - aPart.x, 1e-5), 0.0, 1.0);
    float rest = 1.0 - t;
    vec3 world = position + vec3(0.0, ${float(ironArrival.drop)} * rest * rest * rest, 0.0);
    // Before its window a part is gathered into a point under the reef, where it draws nothing.
    if (uStory < aPart.x) world = vec3(0.0, -50.0, 0.0);
    float glint = uStory >= aPart.y ? exp(-(uStory - aPart.y) / ${float(ironArrival.glintDecay)}) : 0.0;
    vTopLook = vec4(smoothstep(0.0, ${float(ironArrival.showShare)}, t), glint, aPart.z, aPart.w);
    vTopWorld = (modelMatrix * vec4(world, 1.0)).xyz;
    return world;
  }
`;

const plainVertex = /* glsl */ `
  ${arrivalVertex}
  void main() {
    csm_Position = topArrive(position);
  }
`;

const graniteVertex = /* glsl */ `
  ${arrivalVertex}
  attribute vec4 aShareAngles;
  attribute vec4 aShareSpan;
  varying vec4 vShareAngles;
  varying vec4 vShareSpan;
  void main() {
    csm_Position = topArrive(position);
    vShareAngles = aShareAngles;
    vShareSpan = aShareSpan;
  }
`;

/** Only the screen-door: for the stencil count and the shadow map. */
const hiddenFragment = /* glsl */ `
  ${screenDoorGlsl}
  varying vec4 vTopLook;
  void main() {
    if (screenDoorHidden(vTopLook.x)) discard;
  }
`;

const graniteFragment = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${graniteGlsl}
  ${contactGlsl}
  ${shaftLightGlsl}
  ${lanternLightGlsl}
  ${screenDoorGlsl}
  varying vec3 vTopWorld;
  varying vec4 vTopLook;
  varying vec4 vShareAngles;
  varying vec4 vShareSpan;
  float topSunlitShare;
  float topOpen;
  vec3 topFill;

  // Distance from a point of the stone to its nearest joint (from the stone's face, which stands half the open joint
  // inside its share's line); the lines that face the air are no joints.
  float shareJointDistance(vec3 p, int bits) {
    float inset = ${float(joint / 2)};
    float r = length(p.xz);
    float d = 1e3;
    if ((bits & ${jointBits.inner}) != 0) d = min(d, r - vShareSpan.x - inset);
    if ((bits & ${jointBits.outer}) != 0) d = min(d, vShareSpan.y - r - inset);
    if ((bits & ${jointBits.sides}) != 0) {
      d = min(d, dot(p.xz, vec2(-vShareAngles.y, vShareAngles.x)) - inset);
      d = min(d, dot(p.xz, vec2(vShareAngles.w, -vShareAngles.z)) - inset);
    }
    if ((bits & ${jointBits.bottom}) != 0) d = min(d, p.y - vShareSpan.z - inset);
    if ((bits & ${jointBits.top}) != 0) d = min(d, vShareSpan.w - p.y - inset);
    return d;
  }

  void main() {
    {
      if (screenDoorHidden(vTopLook.x)) discard;
      vec3 p = vTopWorld;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      float footprint = max(length(fwidth(p)), 1e-4);
      vec3 albedo;
      float surfaceRoughness;
      vec3 bumped;
      // Far above the sea: nothing on the top is wet.
      graniteSurface(p, n, footprint, vec3(-10.0, -10.0, 1.0), diffuse, vTopLook.z, 1.0, albedo, surfaceRoughness, bumped);
      topOpen = topSkyOpen(p, n);
      topFill = topBounce(p, n, topOpen);
      topSunlitShare = topSunlit(p, n);
      float width = max(0.012, 1.2 * footprint);
      float line = 1.0 - smoothstep(0.3 * width, width, shareJointDistance(p, int(vTopLook.w + 0.5)));
      albedo *= 1.0 - 0.6 * line;
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = mix(surfaceRoughness, 0.9, line);
      csm_FragNormal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
      csm_Emissive = uSunLight * (0.08 * vTopLook.y) * albedo;
    }
  }
`;

const metalFragment = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${contactGlsl}
  ${shaftLightGlsl}
  ${lanternLightGlsl}
  ${screenDoorGlsl}
  ${ironGlsl}
  ${metalGlsl}
  varying vec3 vTopWorld;
  varying vec4 vTopLook;
  float topSunlitShare;
  float topOpen;
  vec3 topFill;
  void main() {
    {
      if (screenDoorHidden(vTopLook.x)) discard;
      vec3 p = vTopWorld;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      vec3 albedo;
      float metalness;
      float roughness;
      metalSurface(vTopLook.w, p, vTopLook.z, albedo, metalness, roughness);
      topOpen = topSkyOpen(p, n);
      topFill = topBounce(p, n, topOpen);
      topSunlitShare = topSunlit(p, n);
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Metalness = metalness;
      csm_Roughness = roughness;
      // A part glints once as it is set: on at once, dying away.
      csm_Emissive = uSunLight * vTopLook.y * 0.03 * albedo;
    }
  }
`;

const litUniforms = { ...atmosphere, ...topUniforms, ...sectionUniforms, ...sunShadowUniforms, ...shaftLightUniforms, ...lanternLightUniforms };

/** The deck and the cornice: granite, cut by the section. */
class TopGraniteMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader: graniteVertex,
      fragmentShader: graniteFragment,
      uniforms: litUniforms,
      patchMap: skyPatchMap("vTopWorld", "topSunlitShare", "topOpen", "topFill"),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      color: palette.granite,
      roughness: 0.7,
      metalness: 0,
      dithering: true,
    });
  }
}

/** The granite in the sun's shadow map: three copies the section's planes and the side from its material. */
class TopGraniteDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor() {
    super({ baseMaterial: MeshDepthMaterial, vertexShader: plainVertex, fragmentShader: hiddenFragment, uniforms: topUniforms, clippingPlanes: sectionPlanes, clipShadows: true });
  }
}

/** Counts the granite's faces into the stencil buffer where the section cuts it, with the stones' (scene/tower/Courses.tsx). */
class TopGraniteStencilMaterial extends CustomShaderMaterial<typeof MeshBasicMaterial> {
  constructor(side: Side) {
    super({
      baseMaterial: MeshBasicMaterial,
      vertexShader: plainVertex,
      fragmentShader: hiddenFragment,
      uniforms: topUniforms,
      clippingPlanes: sectionPlanes,
      side,
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
      stencilWrite: true,
      stencilFunc: AlwaysStencilFunc,
      stencilZPass: side === BackSide ? IncrementWrapStencilOp : DecrementWrapStencilOp,
    });
  }
}

class TopGraniteBackStencilMaterial extends TopGraniteStencilMaterial {
  constructor() {
    super(BackSide);
  }
}

class TopGraniteFrontStencilMaterial extends TopGraniteStencilMaterial {
  constructor() {
    super(FrontSide);
  }
}

/** The bronze, copper, brass and iron of the top, whole. */
class TopMetalMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader: plainVertex,
      fragmentShader: metalFragment,
      uniforms: litUniforms,
      patchMap: skyPatchMap("vTopWorld", "topSunlitShare", "topOpen", "topFill"),
      roughness: 0.4,
      metalness: 1,
      dithering: true,
    });
  }
}

class TopMetalDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor() {
    super({ baseMaterial: MeshDepthMaterial, vertexShader: plainVertex, fragmentShader: hiddenFragment, uniforms: topUniforms });
  }
}

/**
 * The glazing and the chimney: a plain glass shell. It reflects the sky and the sun by Fresnel's share and lets the
 * rest through, a little darkened, so what stands behind it shows; it casts no shadow.
 */
class TopGlassMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { ...atmosphere, ...topUniforms },
      vertexShader: /* glsl */ `
        attribute vec4 aPart;
        uniform float uStory;
        varying vec3 vGlassWorld;
        varying vec3 vGlassNormal;
        varying float vGlassShown;
        void main() {
          float t = clamp((uStory - aPart.x) / max(aPart.y - aPart.x, 1e-5), 0.0, 1.0);
          float rest = 1.0 - t;
          vec3 world = position + vec3(0.0, ${float(ironArrival.drop)} * rest * rest * rest, 0.0);
          if (uStory < aPart.x) world = vec3(0.0, -50.0, 0.0);
          vGlassShown = smoothstep(0.0, ${float(ironArrival.showShare)}, t);
          vGlassWorld = (modelMatrix * vec4(world, 1.0)).xyz;
          vGlassNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * vec4(vGlassWorld, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${noiseGlsl}
        ${skyGlsl}
        ${screenDoorGlsl}
        varying vec3 vGlassWorld;
        varying vec3 vGlassNormal;
        varying float vGlassShown;
        void main() {
          if (screenDoorHidden(vGlassShown)) discard;
          vec3 toEye = normalize(cameraPosition - vGlassWorld);
          vec3 n = normalize(vGlassNormal);
          if (dot(n, toEye) < 0.0) n = -n;
          float cosine = clamp(dot(n, toEye), 0.0, 1.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - cosine, 5.0);
          vec3 mirrored = reflect(-toEye, n);
          vec3 sky = skySpecular(mirrored, n, 0.04);
          vec3 h = normalize(uSunDirection + toEye);
          float sunFresnel = 0.04 + 0.96 * pow(1.0 - clamp(dot(h, toEye), 0.0, 1.0), 5.0);
          vec3 sun = uSunLight * sunFresnel * pow(max(dot(n, h), 0.0), 1500.0) * 60.0 * max(dot(n, uSunDirection), 0.0);
          vec3 reflected = applyFog(fresnel * sky + sun, vGlassWorld);
          // What lies behind passes through less the reflected share and a little absorption.
          float alpha = 1.0 - (1.0 - fresnel) * 0.9;
          gl_FragColor = vec4(reflected / alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
    });
  }
}

extend({
  TopGraniteMaterial,
  TopGraniteDepthMaterial,
  TopGraniteBackStencilMaterial,
  TopGraniteFrontStencilMaterial,
  TopMetalMaterial,
  TopMetalDepthMaterial,
  TopGlassMaterial,
});

declare module "@react-three/fiber" {
  interface ThreeElements {
    topGraniteMaterial: ThreeElement<typeof TopGraniteMaterial>;
    topGraniteDepthMaterial: ThreeElement<typeof TopGraniteDepthMaterial>;
    topGraniteBackStencilMaterial: ThreeElement<typeof TopGraniteBackStencilMaterial>;
    topGraniteFrontStencilMaterial: ThreeElement<typeof TopGraniteFrontStencilMaterial>;
    topMetalMaterial: ThreeElement<typeof TopMetalMaterial>;
    topMetalDepthMaterial: ThreeElement<typeof TopMetalDepthMaterial>;
    topGlassMaterial: ThreeElement<typeof TopGlassMaterial>;
  }
}

/** The top of the tower, part by part in Lantern and lens. */
export function Lantern() {
  const [geometry] = useState(createLantern);

  useFrame(() => {
    const position = store.story.position;
    topUniforms.uStory.value = position;
    updateLanternLight(position);
  });

  return (
    <>
      <mesh geometry={geometry.granite} frustumCulled={false} castShadow receiveShadow>
        <topGraniteMaterial />
        <topGraniteDepthMaterial attach="customDepthMaterial" />
      </mesh>
      <mesh geometry={geometry.granite} frustumCulled={false} renderOrder={1}>
        <topGraniteBackStencilMaterial />
      </mesh>
      <mesh geometry={geometry.granite} frustumCulled={false} renderOrder={1}>
        <topGraniteFrontStencilMaterial />
      </mesh>
      <mesh geometry={geometry.metal} frustumCulled={false} castShadow receiveShadow>
        <topMetalMaterial />
        <topMetalDepthMaterial attach="customDepthMaterial" />
      </mesh>
      <mesh geometry={geometry.glass} frustumCulled={false}>
        <topGlassMaterial />
      </mesh>
    </>
  );
}
