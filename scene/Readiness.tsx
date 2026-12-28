"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { markLoaded, markPartsReady, markSceneFailed } from "@/lib/loadClock";
import { mark } from "@/lib/perf";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { Compiler, hidePart, sceneParts, showPart, type Part } from "@/scene/programs";

/** What is still missing: the parts being compiled, in the order the story needs them, and those ready to be shown. */
type Missing = { waiting: Part[]; ready: Part[] };

const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

function missingFrom({ waiting }: Missing): number {
  return Math.min(Infinity, ...waiting.map(({ needed }) => needed));
}

/**
 * Compiles the scene's shaders without blocking the main thread where the browser compiles in parallel, as they will draw:
 * into the HDR chain's buffer where the chain runs, to the canvas where it does not (scene/Post.tsx); the shadow casters'
 * too where the tier draws a shadow map. First those the page's place in the story needs, with the chain's own passes: then
 * the frame loop starts and the first frame drawn is reported, so the preloader and the scripts know the scene is ready.
 * The other parts follow behind the running scene, a material a frame, and each is drawn once its programs are ready, one a
 * frame; until then the canvas stays covered where the story needs them (store.parts).
 */
export function Readiness({ chain }: { chain: boolean }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const setFrameloop = useThree((state) => state.setFrameloop);
  const framesSinceCompiled = useRef(-1);
  const missing = useRef<Missing>({ waiting: [], ready: [] });

  useEffect(() => {
    let cancelled = false;
    mark("compile starts");
    const compiler = new Compiler(gl, scene, camera, chain ? "target" : "screen", tiers[store.tier].shadowMapSize > 0);
    // With a frozen clock (?clock=, for reproducible shots) everything comes first, so the first frame drawn is whole.
    const from = store.clock.frozen ? Infinity : store.story.position;
    const parts = sceneParts(scene);
    const first = parts.filter(({ needed }) => needed <= from);
    const later = parts.filter(({ needed }) => needed > from);
    for (const part of later) hidePart(part);
    const left: Missing = { waiting: [...later], ready: [] };
    missing.current = left;
    store.parts.until = missingFrom(left);

    const compileLater = async () => {
      const compiling: Promise<unknown>[] = [];
      for (const part of later) {
        await nextFrame();
        if (cancelled) return;
        compiling.push(compiler.part(part).then(() => left.ready.push(part)));
      }
      await Promise.all(compiling);
    };

    const compiled = [compiler.passes(), ...first.map((part) => compiler.part(part))];
    mark("compile asked");
    void Promise.all(compiled)
      .then(() => {
        if (cancelled) return;
        markLoaded("shaders");
        framesSinceCompiled.current = 0;
        setFrameloop("always");
        return compileLater();
      })
      .catch(() => markSceneFailed())
      .finally(() => compiler.dispose());
    return () => {
      cancelled = true;
      for (const part of left.waiting) showPart(part);
      store.parts.until = Infinity;
    };
  }, [chain, gl, scene, camera, setFrameloop]);

  useFrame(() => {
    if (framesSinceCompiled.current < 0) return;
    framesSinceCompiled.current += 1;
    // The frame after the one in which compilation finished: that one has been drawn.
    if (framesSinceCompiled.current === 2) {
      markLoaded("frame");
      if (missing.current.waiting.length === 0) markPartsReady();
    }
    const part = missing.current.ready.shift();
    if (!part) return;
    showPart(part);
    missing.current.waiting = missing.current.waiting.filter((other) => other !== part);
    store.parts.shown += 1;
    store.parts.until = missingFrom(missing.current);
    if (missing.current.waiting.length > 0) return;
    mark("all parts shown");
    markPartsReady();
  });

  return null;
}
