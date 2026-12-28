"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect } from "postprocessing";
import {
  DepthStencilFormat,
  DepthTexture,
  HalfFloatType,
  Material,
  NoBlending,
  ShaderMaterial,
  Uniform,
  UnsignedInt248Type,
  Vector2,
  type Texture,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { perf } from "@/lib/perf";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { chainExpandGlsl, compressUnderTargets } from "@/scene/chain";
import { bloomThreshold } from "@/scene/direction";
import { beamsGlsl, beamsLit, beamsUniforms } from "@/scene/lantern/beams";
import { GpuTimer } from "@/scene/gpuTimer";
import { flashGlsl, flashUniforms } from "@/scene/lantern/flash";
import { chainPrograms } from "@/scene/programs";
import { toneMapping } from "@/scene/sky/toneMapping";

// Before any program is built (scene/Readiness.tsx compiles after mount).
compressUnderTargets();

/**
 * The buffer's compressed radiance back to radiance (scene/chain.ts). A value that is not finite turns black here: bloom
 * would spread that one pixel over the whole frame, which would then flash black.
 */
class ExpandEffect extends Effect {
  constructor() {
    super(
      "ExpandEffect",
      /* glsl */ `
        ${chainExpandGlsl}
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
          bool valid = all(lessThan(abs(inputColor.rgb), vec3(1e4)));
          outputColor = vec4(valid ? chainExpand(inputColor.rgb) : vec3(0.0), inputColor.a);
        }
      `,
      { blendFunction: BlendFunction.SRC },
    );
  }
}

/**
 * The beams' light (scene/lantern/beams.ts) added to the buffer's compressed values, before the expansion, so the haze in
 * front of the lit lens lifts it above its own radiance and bloom sees it (docs/ART_DIRECTION.md, Beams): each pixel's ray
 * rebuilt from the scene's depth through the camera's inverse projection, the part of it inside each beam clipped where it
 * meets the scene (the sky's depth of 1 leaves it open). While the lamp is dark nothing is added and the depth, which is
 * resolved only while it burns (createSceneDepth), is not read. It takes that texture as a uniform of its own: with
 * EffectAttribute.DEPTH the composer would keep a copy of the depth and the stencil, blitted every frame.
 */
class BeamsEffect extends Effect {
  constructor(depth: DepthTexture) {
    super(
      "BeamsEffect",
      /* glsl */ `
        ${beamsGlsl}
        uniform vec3 uBeamEye;
        uniform mat4 uBeamCameraWorld;
        uniform mat4 uBeamProjectionInverse;
        uniform highp sampler2D uBeamDepth;
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
          outputColor = inputColor;
          if (uBeamLight.y <= 0.0) return;
          float depth = texture2D(uBeamDepth, uv).r;
          vec4 view = uBeamProjectionInverse * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
          view.xyz /= view.w;
          vec3 direction = normalize(mat3(uBeamCameraWorld) * view.xyz);
          float far = depth >= 1.0 ? 1e9 : length(view.xyz);
          outputColor.rgb += beamsAlong(uBeamEye, direction, far);
        }
      `,
      {
        blendFunction: BlendFunction.SRC,
        // The shared uniforms' values, which scene/lantern/beams.ts updates in place.
        uniforms: new Map<string, Uniform>([
          ...Object.entries(beamsUniforms).map(([name, uniform]): [string, Uniform] => [name, new Uniform(uniform.value)]),
          ["uBeamDepth", new Uniform(depth)],
        ]),
      },
    );
  }
}

/**
 * The climax's flash (scene/lantern/flash.ts) added to the radiance after the expansion, so bloom sees it. Nothing
 * is added while it is dark, so every other frame is as it was.
 */
class FlashEffect extends Effect {
  constructor() {
    super(
      "FlashEffect",
      /* glsl */ `
        ${flashGlsl}
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
          outputColor = inputColor;
          if (uFlash.w <= 0.0) return;
          outputColor.rgb += flashAt(uv);
        }
      `,
      {
        blendFunction: BlendFunction.SRC,
        // The shared uniforms' values, which scene/lantern/flash.ts updates in place.
        uniforms: new Map(Object.entries(flashUniforms).map(([name, uniform]): [string, Uniform] => [name, new Uniform(uniform.value)])),
      },
    );
  }
}

/** What the chain's effects do on the tiers that have them (lib/quality.ts tiers' post), all in radiance. */
export const postEffects = {
  /**
   * The bloom's soft knee below its threshold (scene/direction.ts bloomThreshold) and the most a pixel brings to it, as
   * shares of the threshold, so the sun's glitter cannot flood the frame.
   */
  bloomKnee: 0.25,
  bloomCap: 2,
  /**
   * The bloom's strength over its threshold: the threshold stands for what the frame is lit to (by day the sun, by
   * night the moon), so what blooms is weighed against it, and the lamp at night glows as the sun's glitter does by day.
   */
  bloomIntensity: 1.6,
  bloomRadius: 0.85,
  /** The grain's largest relative change of radiance, and how often a new grain is drawn on the scene clock. */
  grain: 0.04,
  grainRate: 24,
  /** How much the frame's corners lose; the darkening starts this far from the centre toward each side (the side at 1). */
  vignette: 0.35,
  vignetteStart: 0.5,
} as const;

/**
 * What of each pixel's radiance blooms: what its luminance exceeds the threshold by, eased in over a soft knee below it
 * (so nothing blooms at once), and at most the cap (postprocessing's own prefilter passes a pixel's whole radiance as
 * soon as it crosses, and has no cap).
 */
class BloomPrefilterMaterial extends ShaderMaterial {
  readonly threshold: Uniform<number>;
  private readonly input: Uniform<Texture | null>;

  constructor() {
    const threshold = new Uniform(1);
    const input = new Uniform<Texture | null>(null);
    super({
      uniforms: { inputBuffer: input, uThreshold: threshold },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = position.xy * 0.5 + 0.5;
          gl_Position = vec4(position.xy, 1.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D inputBuffer;
        uniform float uThreshold;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(inputBuffer, vUv).rgb;
          float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-6);
          float knee = uThreshold * ${postEffects.bloomKnee.toFixed(4)};
          float soft = clamp(l - uThreshold + knee, 0.0, 2.0 * knee);
          float above = max(soft * soft / (4.0 * knee), l - uThreshold);
          float kept = min(above, uThreshold * ${postEffects.bloomCap.toFixed(4)});
          gl_FragColor = vec4(c * (kept / l), 1.0);
        }
      `,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.threshold = threshold;
    this.input = input;
  }

  /** Set by postprocessing's LuminancePass before it draws. */
  set inputBuffer(value: Texture | null) {
    this.input.value = value;
  }
}

/**
 * Bloom that skips its passes while its intensity is 0, on a tier lowered below the ones that bloom: the effect stays in
 * the chain's shader (removing it would rebuild the shader), only its passes rest.
 */
class TierBloomEffect extends BloomEffect {
  readonly prefilter: BloomPrefilterMaterial;

  constructor() {
    super({ blendFunction: BlendFunction.ADD, mipmapBlur: true, intensity: 0, radius: postEffects.bloomRadius });
    this.prefilter = new BloomPrefilterMaterial();
    this.luminancePass.fullscreenMaterial = this.prefilter;
  }

  override update(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, deltaTime?: number): void {
    if (this.intensity > 0) super.update(renderer, inputBuffer, deltaTime);
  }
}

/**
 * Film grain in radiance: each device pixel's radiance scaled by a symmetric, triangular random share, drawn anew from the
 * scene clock (so a frozen clock keeps it still and frames reproducible). Its median is the radiance itself, so the
 * horizon behind the text keeps the page colour.
 */
class GrainEffect extends Effect {
  readonly amount: Uniform<number>;
  readonly seed: Uniform<Vector2>;

  constructor() {
    const amount = new Uniform(0);
    const seed = new Uniform(new Vector2());
    super(
      "GrainEffect",
      /* glsl */ `
        uniform float uGrain;
        uniform vec2 uGrainSeed;
        float grainHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
          vec2 cell = floor(gl_FragCoord.xy) + uGrainSeed;
          float n = grainHash(cell) + grainHash(cell + vec2(57.0, 113.0)) - 1.0;
          outputColor = vec4(inputColor.rgb * (1.0 + uGrain * n), inputColor.a);
        }
      `,
      {
        blendFunction: BlendFunction.SRC,
        uniforms: new Map<string, Uniform>([
          ["uGrain", amount],
          ["uGrainSeed", seed],
        ]),
      },
    );
    this.amount = amount;
    this.seed = seed;
  }
}

/**
 * A vignette in radiance that darkens only the frame's corners: its darkening is the product of how far a pixel lies
 * toward a side and toward the top or bottom, so the middle of every side stays whole, and with it the horizon behind
 * the text, which on wide screens runs across the middle and on portrait across the upper part.
 */
class VignetteEffect extends Effect {
  readonly amount: Uniform<number>;

  constructor() {
    const amount = new Uniform(0);
    super(
      "VignetteEffect",
      /* glsl */ `
        uniform float uVignette;
        uniform float uVignetteStart;
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
          vec2 d = abs(uv - 0.5) * 2.0;
          float corner = smoothstep(uVignetteStart, 1.0, d.x) * smoothstep(uVignetteStart, 1.0, d.y);
          outputColor = vec4(inputColor.rgb * (1.0 - uVignette * corner), inputColor.a);
        }
      `,
      {
        blendFunction: BlendFunction.SRC,
        uniforms: new Map<string, Uniform>([
          ["uVignette", amount],
          ["uVignetteStart", new Uniform(postEffects.vignetteStart)],
        ]),
      },
    );
    this.amount = amount;
  }
}

/**
 * The chain's buffer antialiases the scene as browsers antialias a canvas, with four samples, which every WebGL 2 device
 * supports; the canvas itself then needs none (scene/Scene.tsx).
 */
const chainSamples = 4;

type Chain = {
  composer: EffectComposer;
  bloom: TierBloomEffect;
  grain: GrainEffect;
  vignette: VignetteEffect;
};

/**
 * The scene's depth in a texture of the buffer's own, for the beams: the frame loop resolves it with the colour only while
 * the lamp burns. The stencil, which only the scene's own passes read, is never resolved. Both copies cost more than the
 * rest of the chain (a quarter of the frame on a GTX 1650), and three makes them after every render by default.
 */
function createSceneDepth(composer: EffectComposer): DepthTexture {
  const { inputBuffer } = composer;
  const depth = new DepthTexture(inputBuffer.width, inputBuffer.height, UnsignedInt248Type);
  depth.format = DepthStencilFormat;
  inputBuffer.depthTexture = depth;
  inputBuffer.resolveDepthBuffer = false;
  inputBuffer.resolveStencilBuffer = false;
  inputBuffer.dispose();
  return depth;
}

/**
 * The HDR chain (docs/ART_DIRECTION.md, Post-processing): where it runs (lib/quality.ts runsChain), the scene renders
 * into a multisampled half-float buffer, where three draws every material without tone mapping and with linear
 * output, compressed so its samples average as the canvas's did (scene/chain.ts). A first effect pass adds the beams'
 * light, clipped by the scene's depth (scene/lantern/beams.ts), expands the sum back to radiance and adds the climax's
 * flash (scene/lantern/flash.ts), into a second buffer without multisampling; the second pass blooms what is brighter
 * than the threshold (its own passes read that radiance), grains, vignettes and ends in the tone mapping, the renderer's
 * operator at its exposure, before the sRGB output. Bloom, grain and vignette follow the current tier by their
 * uniforms, so a lowered tier changes no program. Elsewhere the renderer draws to the canvas and tone-maps in every
 * material. The chain is chosen once, for the tier the scene starts on, so a lowered tier never changes what the
 * materials compile to (scene/Readiness.tsx).
 */
export function Post({ chain }: { chain: boolean }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const dpr = useThree((state) => state.viewport.dpr);
  const built = useRef<Chain | null>(null);
  const timer = useRef<GpuTimer | null>(null);

  useEffect(() => {
    if (!chain) return;
    const composer = new EffectComposer(gl, {
      frameBufferType: HalfFloatType,
      depthBuffer: true,
      stencilBuffer: true,
      multisampling: chainSamples,
    });
    // The expanded radiance is drawn by a full-screen pass, which needs no samples, depth or stencil of its own.
    composer.outputBuffer.samples = 0;
    composer.outputBuffer.depthBuffer = false;
    composer.outputBuffer.stencilBuffer = false;
    composer.outputBuffer.dispose();
    const render = new RenderPass(scene, camera);
    // The scene's background colour makes three clear colour, depth and stencil itself (the section's caps count in
    // the stencil), so the pass's own clear would only repeat it.
    render.clear = false;
    composer.addPass(render);
    const light = new EffectPass(camera, new BeamsEffect(createSceneDepth(composer)), new ExpandEffect(), new FlashEffect());
    composer.addPass(light);
    const bloom = new TierBloomEffect();
    const grain = new GrainEffect();
    const vignette = new VignetteEffect();
    const effects = new EffectPass(camera, bloom, grain, vignette, new ToneMappingEffect({ mode: toneMapping.chainMode }));
    // The 8-bit output is dithered as the materials dither the canvas, so the sky's gradients do not band.
    effects.dithering = true;
    composer.addPass(effects);
    built.current = { composer, bloom, grain, vignette };
    // The blur's two materials are fields of its pass that its types leave out.
    const blur = Object.values(bloom.mipmapBlurPass).filter((value) => value instanceof Material);
    chainPrograms.passes = [
      ...[light.fullscreenMaterial, bloom.prefilter, ...blur].map((material) => ({ material, surface: "target" as const })),
      { material: effects.fullscreenMaterial, surface: "screen" },
    ];
    chainPrograms.buffer = composer.inputBuffer;
    return () => {
      chainPrograms.passes = [];
      chainPrograms.buffer = null;
      composer.dispose();
      built.current = null;
    };
  }, [chain, gl, scene, camera]);

  useEffect(() => {
    built.current?.composer.setSize(width, height);
  }, [chain, width, height, dpr]);

  useFrame((_, delta) => {
    const current = built.current;
    if (!current) {
      gl.render(scene, camera);
      return;
    }
    const { composer, bloom } = current;
    composer.inputBuffer.resolveDepthBuffer = beamsLit();
    const { post } = tiers[store.tier];
    const threshold = bloomThreshold(store.story.position);
    bloom.prefilter.threshold.value = threshold;
    bloom.intensity = post.bloom ? postEffects.bloomIntensity / threshold : 0;
    current.grain.amount.value = post.grain ? postEffects.grain : 0;
    const frame = Math.floor(store.clock.time * postEffects.grainRate) % 997;
    current.grain.seed.value.set((frame * 37) % 211, (frame * 53) % 199);
    current.vignette.amount.value = post.vignette ? postEffects.vignette : 0;
    if (!perf.timing) {
      composer.render(delta);
      return;
    }
    timer.current ??= new GpuTimer(gl.getContext());
    timer.current.begin();
    composer.render(delta);
    timer.current.end();
    timer.current.collect(perf.gpuMs);
  }, 1);

  return null;
}
