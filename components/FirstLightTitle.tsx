"use client";

import { useRef, type ReactNode } from "react";
import { climax } from "@/lib/beats";
import { clockworkAt } from "@/lib/build";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { store } from "@/lib/store";

/**
 * First light's title (docs/ART_DIRECTION.md, Typography and Signature moments 5): its weight follows the clockwork's
 * winding from light when run down to regular just short of full, back and forth with the crank and the keeper, then goes
 * to its full weight (lit) at the climax over the flash's decay on the flash curve (lib/beats.ts climax), and back to light over the set
 * duration when the story goes back above First light, which resets the crank. The DOM finds the climax itself, from the
 * crank's latch and the keeper's winding (lib/build.ts clockworkAt), so the title changes without the scene too. With
 * reduced motion it stays light until full and then takes its full weight at once; a page that opens or jumps past the winding shows
 * its weight at once. It reads the store every frame through gsap.ticker, never React state.
 */
export function FirstLightTitle({ id, children }: Readonly<{ id: string; children: ReactNode }>) {
  const title = useRef<HTMLHeadingElement>(null);

  useGSAP(() => {
    const element = title.current;
    if (!element) return;
    // The type tokens' weights (app/globals.css, @theme static).
    const style = getComputedStyle(document.documentElement);
    const weightOf = (name: string) => Number.parseFloat(style.getPropertyValue(`--font-weight-${name}`));
    const light = weightOf("light");
    const regular = weightOf("regular");
    const lit = weightOf("lit");
    const jumped = watchJumps();
    /** The winding the weight follows, 0 to 1, and how far the climax has taken it on to its full weight. */
    const shown = { winding: 0, climax: 0 };
    let first = true;
    let full = false;
    let tween: gsap.core.Tween | null = null;
    let written = light;

    const tick = () => {
      const still = store.motion === "still";
      const atOnce = jumped() || first || still;
      first = false;
      const wound = clockworkAt(store.story.position, store.interaction.crank, still);
      const wasFull = full;
      full = wound >= 100;
      const winding = still && !full ? 0 : wound / 100;
      if (atOnce) {
        tween?.kill();
        tween = null;
        shown.winding = winding;
        shown.climax = full ? 1 : 0;
      } else if (full !== wasFull || (wound === 0 && shown.winding > 0 && !tween)) {
        // The climax, or a reset above First light, where the winding falls to nothing in one step.
        tween?.kill();
        const { duration, ease } = motion();
        if (full) shown.winding = 1;
        tween = full
          ? gsap.to(shown, { climax: 1, duration: climax.decay, ease: ease.flash })
          : gsap.to(shown, { winding: 0, climax: 0, duration: duration.set, ease: ease.set });
        tween.eventCallback("onComplete", () => {
          tween = null;
        });
      } else if (!tween || (wound > 0 && shown.climax === 0)) {
        // Wound again while the weight still falls back from a winding let go.
        tween?.kill();
        tween = null;
        shown.winding = winding;
      }

      const { interpolate } = gsap.utils;
      const weight = Math.round(interpolate(interpolate(light, regular, shown.winding), lit, shown.climax) * 10) / 10;
      if (weight === written) return;
      written = weight;
      element.style.fontWeight = String(weight);
    };

    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
    };
  });

  return (
    <h2 ref={title} id={id} data-text="" className="type-display">
      {children}
    </h2>
  );
}
