"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Object3D } from "three";
import { markLoaded, markPartsReady, markSceneFailed } from "@/lib/loadClock";
import { log, perf } from "@/lib/perf";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { partStages } from "@/scene/direction";
import { compileParts, finished, firstDraws, hideParts, sceneParts, showParts, type Rig } from "@/scene/programs";

/**
 * The driver goes on with its programs after the browser calls them ready, and a first draw waits for it: so behind the
 * running scene a stage rests, as a share of the time its programs took, at most this many milliseconds, before it draws.
 */
const driverRest = { share: 0.25, most: 1500 } as const;

/** A first draw takes up to a tenth of a second, so it waits until the page has not scrolled for this many frames. */
const restsAfter = 12;

/** A visitor who never stops scrolling gets a stage's first draws after this many frames. */
const waitsAtMost = 60;

/** Nearer than this to the first missing part, in story units, there is no more time to wait. */
const near = 0.4;

const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * Makes the scene's programs ready stage by stage (scene/programs.ts): first those of the first stage and of all that the
 * page's place in the story needs, with the heavy programs of every stage and the HDR chain's own passes; then the frame loop starts and the first frame drawn is reported, so the preloader and the
 * scripts know the scene is ready. The other stages follow behind the running scene in the story's order (scene/direction.ts
 * partNeeded), one at a time: all its programs compiled, then each drawn once out of sight, one a frame and while the page
 * rests, then its parts shown, and only then the next stage (scene/direction.ts partStages) is asked for, so no program ever draws for the first time while
 * another is in the making. Until then the canvas stays covered where the story needs what is missing (store.parts).
 */
export function Readiness() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const setFrameloop = useThree((state) => state.setFrameloop);
  const framesSinceOpen = useRef(-1);
  const opened = useRef<(() => void) | null>(null);
  const draw = useRef<(() => void) | null>(null);
  const waited = useRef(0);
  const scroll = useRef({ position: Number.NaN, still: 0 });

  useEffect(() => {
    let cancelled = false;
    const rig: Rig = { gl, scene, camera, shadowMapSize: tiers[store.tier].shadowMapSize };
    let missing = sceneParts(scene);
    const drawnBefore = new Set<Object3D>();
    hideParts(missing);

    /** The next stage, with everything the page's place needs; all of it with a frozen clock (?clock=), whose first frame is kept. */
    const nextStage = () => {
      const place = store.clock.frozen && !perf.stages ? Infinity : store.story.position;
      const first = missing[0]?.needed ?? Infinity;
      const reach = Math.max(partStages.find((stage) => stage >= first) ?? Infinity, place);
      const parts = missing.filter(({ needed }) => needed <= reach);
      missing = missing.filter(({ needed }) => needed > reach);
      return parts;
    };

    const inFrame = (run: () => void) =>
      new Promise<void>((resolve) => {
        draw.current = () => {
          run();
          resolve();
        };
      });

    const makeReady = async (open: boolean) => {
      const parts = nextStage();
      const ahead = open ? [] : missing.filter(({ heavy }) => heavy);
      const asked = performance.now();
      log(`stage ${parts[0]?.needed ?? 0} asked (${parts.length} parts, ${ahead.length} ahead)`);
      await compileParts(rig, parts, ahead, !open);
      const took = performance.now() - asked;
      log("  compiled");
      waited.current = 0;
      if (open) await pause(Math.min(took * driverRest.share, driverRest.most));
      for (const run of firstDraws(rig, parts, ahead, drawnBefore)) {
        if (cancelled) return;
        if (open) await inFrame(run);
        else run();
        const drawn = performance.now();
        await finished(gl);
        log(`  drawn once, ${Math.round(performance.now() - drawn)} ms`);
      }
      if (cancelled) return;
      showParts(rig, parts);
      store.parts.until = missing[0]?.needed ?? Infinity;
      log("  shown");
    };

    const prepare = async () => {
      await makeReady(false);
      // A page that opens in the middle of the story may have been put there meanwhile (lib/place.ts).
      while (!cancelled && store.story.position >= store.parts.until) await makeReady(false);
      if (cancelled) return;
      const firstFrames = new Promise<void>((resolve) => {
        opened.current = resolve;
      });
      markLoaded("shaders");
      framesSinceOpen.current = 0;
      setFrameloop("always");
      await firstFrames;
      await finished(gl);
      log("open");
      while (!cancelled && (missing[0]?.needed ?? Infinity) < perf.until) await makeReady(true);
      if (!cancelled) markPartsReady();
      log("everything ready");
    };
    prepare().catch(() => markSceneFailed());

    return () => {
      cancelled = true;
      showParts(rig, missing);
      store.parts.until = Infinity;
    };
  }, [gl, scene, camera, setFrameloop]);

  useFrame(() => {
    if (framesSinceOpen.current < 0) return;
    framesSinceOpen.current += 1;
    // The frame after the one in which everything was ready: that one has been drawn.
    if (framesSinceOpen.current === 2) {
      markLoaded("frame");
      opened.current?.();
    }
    const { position } = store.story;
    scroll.current.still = position === scroll.current.position ? scroll.current.still + 1 : 0;
    scroll.current.position = position;
    const run = draw.current;
    if (!run) return;
    waited.current += 1;
    const urgent = store.parts.cover !== null || position > store.parts.until - near || waited.current > waitsAtMost;
    if (scroll.current.still < restsAfter && !urgent) return;
    draw.current = null;
    // Before this frame's own drawing (scene/Post.tsx), which clears what it leaves.
    run();
  });

  return null;
}
