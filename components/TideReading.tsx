"use client";

import { useRef } from "react";
import { lowWaterStands, tide } from "@/lib/beats";
import { hero } from "@/lib/content";
import { gsap, useGSAP } from "@/lib/gsap";
import { tideHeight } from "@/lib/lighthouse/tide";
import { store } from "@/lib/store";

const readingAt = (position: number) => hero.tide(tideHeight(tide(position)), position >= lowWaterStands);

const atStart = readingAt(0);

/** The hero's live reading of the tide the scene draws, written on gsap.ticker and only when its text changes; the server renders the story's start. */
export function TideReading() {
  const reading = useRef<HTMLParagraphElement>(null);

  useGSAP(() => {
    const element = reading.current;
    if (!element) return;
    let shown = atStart;
    const tick = () => {
      const next = readingAt(store.story.position);
      if (next === shown) return;
      shown = next;
      element.textContent = next;
    };
    gsap.ticker.add(tick);
    tick();
    return () => gsap.ticker.remove(tick);
  });

  return (
    <p ref={reading} data-tide-reading="" data-text="surface" className="type-reading">
      {atStart}
    </p>
  );
}
