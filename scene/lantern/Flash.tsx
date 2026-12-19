"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { AddEquation, CustomBlending, OneFactor, OneMinusSrcColorFactor, PlaneGeometry, ShaderMaterial, type Mesh } from "three";
import { store } from "@/lib/store";
import { flashGlsl, flashLit, flashUniforms, updateFlash } from "@/scene/lantern/flash";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { atmosphere } from "@/scene/sky/atmosphere";

/**
 * The flash on the canvas, where no HDR chain runs (scene/Post.tsx carries it there): a full-screen mesh over
 * everything. The canvas holds what the tone mapping displayed, so it adds the change the flash's light makes over the
 * night horizon's display, as the beams do (scene/lantern/Beams.tsx), but blends it as a screen (s + d (1 − s)), so
 * that over bright pixels it approaches white instead of overshooting: s is the change divided by what the horizon's
 * display leaves below white, so over the horizon the screen gives what the tone mapping shows of it lit by the flash.
 */
class FlashMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { ...flashUniforms, uHorizon: atmosphere.uHorizon },
      vertexShader: /* glsl */ `
        varying vec2 vFlashUv;
        void main() {
          vFlashUv = position.xy * 0.5 + 0.5;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${flashGlsl}
        uniform vec3 uHorizon;
        varying vec2 vFlashUv;
        void main() {
          vec3 radiance = flashAt(vFlashUv);
          #ifdef TONE_MAPPING
            vec3 shown = linearToOutputTexel(vec4(toneMapping(uHorizon + radiance), 1.0)).rgb;
            vec3 horizon = linearToOutputTexel(vec4(toneMapping(uHorizon), 1.0)).rgb;
            gl_FragColor = vec4((shown - horizon) / max(1.0 - horizon, 1e-3), 1.0);
          #else
            gl_FragColor = vec4(radiance, 1.0);
          #endif
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcColorFactor,
    });
  }
}

extend({ FlashMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    flashMaterial: ThreeElement<typeof FlashMaterial>;
  }
}

/** Over everything, the beams' cones (glazing + 1) included. */
const flashRenderOrder = glassRenderOrder.glazing + 2;

/**
 * The climax's flash (scene/lantern/flash.ts): sets its uniforms every frame, after the Director has advanced it and
 * posed the camera; where no HDR chain runs it draws the full-screen mesh, mounted from the start (compiled with the
 * rest) and hidden while the flash is dark.
 */
export function Flash({ chain }: { chain: boolean }) {
  const [geometry] = useState(() => new PlaneGeometry(2, 2));
  const mesh = useRef<Mesh>(null);

  useFrame((state) => {
    updateFlash(state.camera, store.flash.level, state.size.width / state.size.height);
    if (mesh.current) mesh.current.visible = flashLit();
  });

  if (chain) return null;
  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={flashRenderOrder}>
      <flashMaterial />
    </mesh>
  );
}
