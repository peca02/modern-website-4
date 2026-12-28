"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { markLoaded, markSceneFailed } from "@/lib/loadClock";
import { mark, markDraw } from "@/lib/perf";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { compilePrograms, drawOnce } from "@/scene/programs";

/**
 * Makes every program ready before the first frame, so nothing later in the story waits for one: compiles them all, as they
 * will draw (scene/programs.ts), and draws every part of the scene once out of sight. Then it starts the frame loop and
 * reports the first frame drawn, so the preloader and the scripts know the scene is ready.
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
      mark("compile starts");
      await compilePrograms(gl, scene, camera, shadowMapSize > 0);
      if (cancelled) return;
      mark("all compiled");
      await drawOnce(gl, scene, camera, shadowMapSize, markDraw);
      if (cancelled) return;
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
