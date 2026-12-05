"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { markLoaded, markSceneFailed } from "@/lib/loadClock";

/**
 * Compiles every shader before the first frame (without blocking the main thread where the browser
 * compiles in parallel), starts the frame loop, and reports the first frame drawn, so the preloader and
 * the scripts know the scene is ready.
 */
export function Readiness() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const setFrameloop = useThree((state) => state.setFrameloop);
  const framesSinceCompiled = useRef(-1);

  useEffect(() => {
    let cancelled = false;
    gl.compileAsync(scene, camera).then(
      () => {
        if (cancelled) return;
        markLoaded("shaders");
        framesSinceCompiled.current = 0;
        setFrameloop("always");
      },
      () => markSceneFailed(),
    );
    return () => {
      cancelled = true;
    };
  }, [gl, scene, camera, setFrameloop]);

  useFrame(() => {
    if (framesSinceCompiled.current < 0) return;
    framesSinceCompiled.current += 1;
    // The frame after the one in which compilation finished: that one has been drawn.
    if (framesSinceCompiled.current === 2) markLoaded("frame");
  });

  return null;
}
