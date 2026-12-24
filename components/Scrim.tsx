"use client";

import { useRef } from "react";
import { scrims, scrimTones, type ScrimTone } from "@/lib/beats";
import { gsap, useGSAP } from "@/lib/gsap";
import { store } from "@/lib/store";
import { sample } from "@/lib/track";

const toneClass: Readonly<Record<ScrimTone, string>> = {
  fog: "bg-page",
  water: "bg-night-water",
};

/**
 * The soft shade between the scene and the text (docs/ART_DIRECTION.md, Page tone and palette and Layout and framing):
 * fog, the page colour, under chart-ink and deeper water, night-water, under lamp, from the text's side on wide screens
 * and from below on portrait. It lies over the canvas and under everything else, only while the scene is live. Its
 * strength follows the story (lib/beats.ts scrims) on gsap.ticker, never React state.
 */
export function Scrim() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const layers = scrimTones.map((tone) => ({ tone, element: root.current?.querySelector<HTMLElement>(`[data-scrim="${tone}"]`), shown: "" }));
    const tick = () => {
      const strengths = scrims[store.viewport.wide ? "wide" : "portrait"];
      for (const layer of layers) {
        if (!layer.element) continue;
        const strength = sample(strengths[layer.tone], store.story.position).toFixed(3);
        if (strength === layer.shown) continue;
        layer.element.style.opacity = strength;
        layer.shown = strength;
      }
    };
    gsap.ticker.add(tick);
    tick();
    return () => gsap.ticker.remove(tick);
  });

  return (
    <div ref={root} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 opacity-0 scene-live:opacity-100">
      {scrimTones.map((tone) => (
        <div key={tone} data-scrim={tone} className={`absolute inset-0 mask-text-below opacity-0 wide:mask-text-side ${toneClass[tone]}`} />
      ))}
    </div>
  );
}
