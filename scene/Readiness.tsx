"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { allowQuiet, markLoaded, markSceneFailed, markShaders } from "@/lib/loadClock";
import { log } from "@/lib/perf";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { compilePrograms, drawOnce, makesInBackground, priceOfOne } from "@/scene/programs";

/** The share of the shaders' time that goes into making the programs ready, on a first visit; the rest is their first draws. */
const compiling = 0.96;

/**
 * On some computers every new program costs the graphics driver about a second, however small it is, and the browser reports
 * programs ready that the driver is still making; a first draw then waits for it, and everything on the page with it, for
 * seconds (measured on the owner's: twelve once, none the next time). So the first program is made and drawn alone, which
 * tells its price. All of them take at least `all` times that, side by side, at most `longest` seconds; where that is over
 * `from`, the first draws wait so long and the sea lies still while they last.
 */
const slow = { all: 17, longest: 24, from: 8 } as const;

/** Seconds before the first draws the sea is asked to come to rest, and the longest that is waited for. */
const hush = { before: 1, longest: 3 } as const;

const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Brings the preloader's sea to rest, while there is one (components/Preloader.tsx). */
async function hushed(): Promise<void> {
  store.opening.hush = true;
  const started = performance.now();
  while (store.opening.pace > 0 && document.documentElement.dataset.preloader === "held" && performance.now() - started < hush.longest * 1000) await pause(30);
  // The last of the moving sea is on the screen.
  await pause(60);
}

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
      const price = makesInBackground(gl) ? await priceOfOne(gl, scene, camera) : 0;
      if (cancelled) return;
      const least = Math.min(price * slow.all, slow.longest);
      const patient = least > slow.from;
      if (patient) allowQuiet(least / 2);
      log(`a program costs ${price.toFixed(2)} s, all at least ${least.toFixed(1)}`);
      const asked = performance.now();
      let ready = 0;
      const advance = () => {
        if (!cancelled) markShaders(compiling * (patient ? Math.min(ready, (performance.now() - asked) / 1000 / (least - hush.before)) : ready));
      };
      const advancing = patient ? window.setInterval(advance, 200) : null;
      await compilePrograms(gl, scene, camera, shadowMapSize > 0, (share) => {
        ready = share;
        advance();
      });
      ready = 1;
      log("compiled");
      while (!cancelled && patient && (performance.now() - asked) / 1000 < least - hush.before) await pause(100);
      if (!cancelled && patient) await hushed();
      log("at rest");
      if (advancing !== null) window.clearInterval(advancing);
      if (cancelled) return;
      advance();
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
