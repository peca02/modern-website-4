"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { markLoaded, markSceneFailed, markShaders } from "@/lib/loadClock";
import { log, perf } from "@/lib/perf";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { compilePrograms, drawOnce } from "@/scene/programs";

/** The share of the shaders' time that goes into making the programs ready, on a first visit; the rest is their first draws. */
const compiling = 0.96;

/**
 * Makes every program ready before the first frame, so nothing later in the story waits for one: compiles them all, as they
 * will draw (scene/programs.ts), and draws every part of the scene once out of sight. It reports how far it has come all the while.
 * Then it starts the frame loop and reports the first frame drawn, so the preloader and the scripts know the scene is ready.
 */
export function Readiness() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const setFrameloop = useThree((state) => state.setFrameloop);
  const framesSinceReady = useRef(-1);

  useEffect(() => {
    let cancelled = false;
    const prepare = async () => {
      const { shadowMapSize } = tiers[store.tier];
      const asked = performance.now();
      log("programs asked");
      await compilePrograms(gl, scene, camera, shadowMapSize > 0, (share) => {
        if (!cancelled) markShaders(compiling * share);
      });
      if (cancelled) return;
      log("compiled");
      if (perf.mode === "rest") {
        const seconds = Math.max((performance.now() - asked) / 1000 - 2, 0) * 0.7;
        const from = performance.now();
        // The lines go on through the rest: their last part before the first draws.
        while (performance.now() - from < seconds * 1000) await new Promise((resolve) => window.setTimeout(resolve, 100));
        log(`rested ${seconds.toFixed(1)} s`);
        if (cancelled) return;
      }
      await drawOnce(gl, scene, camera, shadowMapSize, (share) => {
        if (!cancelled) markShaders(compiling + (1 - compiling) * share);
      });
      if (cancelled) return;
      log("drawn once");
      markLoaded("shaders");
      framesSinceReady.current = 0;
      setFrameloop("always");
    };
    prepare().catch(() => markSceneFailed());
    return () => {
      cancelled = true;
    };
  }, [gl, scene, camera, setFrameloop]);

  useFrame(() => {
    if (framesSinceReady.current < 0) return;
    framesSinceReady.current += 1;
    // The frame after the one in which everything was ready: that one has been drawn.
    if (framesSinceReady.current === 2) markLoaded("frame");
  });

  return null;
}
