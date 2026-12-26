"use client";

import { useRef, type ReactNode } from "react";
import { climax } from "@/lib/beats";
import { clockworkAt } from "@/lib/build";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { store } from "@/lib/store";

/**
 * First light's title (docs/ART_DIRECTION.md, Typography and Signature moments 5): light until the winding is full,
 * then, at the climax, bold over the flash's decay on the flash curve (lib/beats.ts climax), and back to light when the
 * story goes back above First light, which resets the crank. The DOM finds the climax itself, from the crank's latch and
 * the keeper's winding (lib/build.ts clockworkAt), so the title changes without the scene too. With reduced motion, and
 * on a page that opens or jumps past the winding, it changes at once. It reads the store every frame through gsap.ticker,
 * never React state.
 */
export function FirstLightTitle({ id, children }: Readonly<{ id: string; children: ReactNode }>) {
  const title = useRef<HTMLHeadingElement>(null);

  useGSAP(() => {
    const element = title.current;
    if (!element) return;
    // The type tokens' weights (app/globals.css, @theme static).
    const style = getComputedStyle(document.documentElement);
    const light = Number.parseFloat(style.getPropertyValue("--font-weight-light"));
    const bold = Number.parseFloat(style.getPropertyValue("--font-weight-bold"));
    const jumped = watchJumps();
    let shown: boolean | null = null;
    let tween: gsap.core.Tween | null = null;

    const tick = () => {
      const landed = jumped();
      const still = store.motion === "still";
      const full = clockworkAt(store.story.position, store.interaction.crank, still) >= 100;
      if (full === shown && !(landed && tween)) return;
      const first = shown === null;
      shown = full;
      tween?.kill();
      tween = null;
      if (first && !full) return;
      const fontWeight = full ? bold : light;
      if (first || still || landed) {
        gsap.set(element, { fontWeight });
        return;
      }
      const { duration, ease } = motion();
      tween = full
        ? gsap.to(element, { fontWeight, duration: climax.decay, ease: ease.flash })
        : gsap.to(element, { fontWeight, duration: duration.set, ease: ease.set });
    };

    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
    };
  });

  return (
    <h2 ref={title} id={id} data-text="course" className="type-display">
      {children}
    </h2>
  );
}
