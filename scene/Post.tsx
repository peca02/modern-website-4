"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BlendFunction, Effect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect } from "postprocessing";
import { HalfFloatType } from "three";
import { chainExpandGlsl, compressUnderTargets } from "@/scene/chain";
import { toneMapping } from "@/scene/sky/toneMapping";

// Before any program is built (scene/Readiness.tsx compiles after mount).
compressUnderTargets();

/** The chain's first effect: the buffer's compressed radiance back to radiance (scene/chain.ts). */
class ExpandEffect extends Effect {
  constructor() {
    super(
      "ExpandEffect",
      /* glsl */ `
        ${chainExpandGlsl}
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
          outputColor = vec4(chainExpand(inputColor.rgb), inputColor.a);
        }
      `,
      { blendFunction: BlendFunction.SRC },
    );
  }
}

/**
 * The chain's buffer antialiases the scene as browsers antialias a canvas, with four samples, which every WebGL 2 device
 * supports; the canvas itself then needs none (scene/Scene.tsx).
 */
const chainSamples = 4;

/**
 * The HDR chain (docs/ART_DIRECTION.md, Post-processing): where it runs (lib/quality.ts runsChain), the scene renders
 * into a multisampled half-float buffer, where three draws every material without tone mapping and with linear
 * output, compressed so its samples average as the canvas's did (scene/chain.ts); one effect pass expands it and ends
 * in the tone mapping, the renderer's operator at its exposure, before the sRGB output. Elsewhere the renderer draws
 * to the canvas and tone-maps in every material. The chain is chosen once, for the tier the scene starts on, so a
 * lowered tier never changes what the materials compile to (scene/Readiness.tsx).
 */
export function Post({ chain }: { chain: boolean }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const dpr = useThree((state) => state.viewport.dpr);
  const composer = useRef<EffectComposer | null>(null);

  useEffect(() => {
    if (!chain) return;
    const created = new EffectComposer(gl, {
      frameBufferType: HalfFloatType,
      depthBuffer: true,
      stencilBuffer: true,
      multisampling: chainSamples,
    });
    const render = new RenderPass(scene, camera);
    // The scene's background colour makes three clear colour, depth and stencil itself (the section's caps count in
    // the stencil), so the pass's own clear would only repeat it.
    render.clear = false;
    created.addPass(render);
    const effects = new EffectPass(camera, new ExpandEffect(), new ToneMappingEffect({ mode: toneMapping.chainMode }));
    // The 8-bit output is dithered as the materials dither the canvas, so the sky's gradients do not band.
    effects.dithering = true;
    created.addPass(effects);
    composer.current = created;
    return () => {
      created.dispose();
      composer.current = null;
    };
  }, [chain, gl, scene, camera]);

  useEffect(() => {
    composer.current?.setSize(width, height);
  }, [chain, width, height, dpr]);

  useFrame((_, delta) => {
    if (composer.current) composer.current.render(delta);
    else gl.render(scene, camera);
  }, 1);

  return null;
}
