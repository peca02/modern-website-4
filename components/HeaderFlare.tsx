"use client";

import { useRef } from "react";
import { FlareMark } from "@/components/FlareMark";
import { moments, thresholds } from "@/lib/beats";
import { clockworkAt } from "@/lib/build";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { groupBearing, lensFullSpeed, lightStage, sinceBeam } from "@/lib/light";
import { loadSnapshot } from "@/lib/loadClock";
import { store } from "@/lib/store";

/** A flash stands whole for `hold` seconds, then dies over the tide duration to `rest`, the mark's opacity between flashes. */
const flash = { hold: 0.12, rest: 0.35 } as const;

/**
 * Seconds by which the time since the last beam jumps, from one frame to the next, when a beam passes the eye; the beams
 * of a group pass 2.5 s apart (lib/light.ts).
 */
const passing = 1.25;

/** While Landfall's question is open a flash would give the answer away: until the right one, or the story's turn. */
function questionOpen(position: number): boolean {
  return position >= moments.question[0] && position < thresholds.landfallTurn[1] && store.interaction.landfall !== "right";
}

/**
 * The wordmark's flare (docs/ART_DIRECTION.md, Visual signature): steady until the climax, then flashing in the light's
 * rhythm, each time a beam of the scene's lens passes the visitor's eye. A beam counts as passing whichever of the two
 * turns past the other, so a camera that overtakes it flashes too. Without the live scene the rhythm runs on its own
 * from the moment the winding turned full. Steady too while Landfall's question is open, and with reduced motion. It
 * reads the store every frame through gsap.ticker, never React state.
 */
export function HeaderFlare() {
  const root = useRef<HTMLSpanElement>(null);

  useGSAP(() => {
    const element = root.current;
    if (!element) return;
    const { duration, ease } = motion();
    const dying = gsap.parseEase(ease.flash);
    const jumped = watchJumps();
    /** 1 while the mark stands steady, 0 while it flashes. */
    const state = { steady: 1 };
    let tween: gsap.core.Tween | null = null;
    let first = true;
    let steady = true;
    let full = false;
    let live = false;
    /** When the winding turned full, when the last flash started, and the time since the last beam a frame ago, seconds. */
    let wound = 0;
    let flashed = 0;
    let before = 0;
    let written = 1;

    const tick = () => {
      const now = gsap.ticker.time;
      const { position } = store.story;
      const still = store.motion === "still";
      const wasFull = full;
      full = lightStage(clockworkAt(position, store.interaction.crank, still)) === "full";
      const wasLive = live;
      live = loadSnapshot().scene === "ready";
      const atOnce = jumped() || first || still;
      const climax = full && !wasFull;
      first = false;

      if (climax) wound = now;
      const since = live ? sinceBeam(store.lens.angle, store.lens.bearing) : sinceBeam(lensFullSpeed * (now - wound), groupBearing);
      // The climax's flash is a beam crossing the camera, so the first flash starts with it.
      if (climax && !atOnce) flashed = now;
      else if (atOnce || live !== wasLive || store.clock.frozen) flashed = now - since;
      else if (Math.abs(since - before) > passing) flashed = now;
      before = since;

      const steadyNow = !full || still || questionOpen(position);
      if (steadyNow !== steady || (atOnce && tween)) {
        steady = steadyNow;
        tween?.kill();
        tween = null;
        const to = steady ? 1 : 0;
        if (atOnce || climax) state.steady = to;
        else tween = gsap.to(state, { steady: to, duration: duration.set, ease: ease.set });
      }

      const lit = 1 - dying(gsap.utils.clamp(0, 1, (now - flashed - flash.hold) / duration.tide));
      const level = flash.rest + (1 - flash.rest) * Math.max(lit, state.steady);
      const opacity = Math.round(level * 1000) / 1000;
      if (opacity === written) return;
      written = opacity;
      element.style.opacity = String(opacity);
    };

    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
    };
  });

  return (
    <span ref={root} data-flare="">
      <FlareMark className="h-5 w-auto fill-light" />
    </span>
  );
}
