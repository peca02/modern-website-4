"use client";

import { useRef } from "react";
import { cornerScrim, edgeScrim, layout, railingScrim, scrims, scrimTones, textChapterAt, type ChapterId, type ScrimTone } from "@/lib/beats";
import { clockworkAt, zoomShare } from "@/lib/build";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { standsOverDark } from "@/lib/ground";
import { watchJumps } from "@/lib/jump";
import { store } from "@/lib/store";
import { lerp, sample } from "@/lib/track";

export const toneClass: Readonly<Record<ScrimTone, string>> = {
  fog: "bg-page",
  water: "bg-night-water",
};

/** Where a scrim lies: behind the chapters' text, or behind the header's fixed elements at the frame's edge. */
export const placeClass = {
  text: "mask-text-below wide:mask-text-side",
  edge: "mask-header wide:mask-margin",
} as const;

export const places = ["text", "edge"] as const;

type Shades = Record<ScrimTone, number>;

/**
 * The soft shade between the scene and the text (docs/ART_DIRECTION.md, Page tone and palette and Layout and framing):
 * fog, the page colour, under chart-ink and deeper water, night-water, under lamp, from the text's side on wide screens
 * and from below on portrait; and one at the frame's edge, along the right margin on wide screens, behind the chapter
 * scale or its button, and along the top on portrait, behind the button and the wordmark. It lies over the canvas and under everything else, only while the scene is live.
 * Its strength follows the story (lib/beats.ts scrims and edgeScrim) on gsap.ticker, never React state; what is bound to
 * a change goes over in time, wherever the scroll rests: from one chapter's scrim to the next one's where the texts
 * change (components/TextMotion.tsx), and the edge's tone as the scale on it changes colour. First light's, which
 * carries the text over the foam its zoom brings, goes as the winding widens the frame, so the climax's flash fills the
 * whole screen; with reduced motion, which has no flash, it stays.
 */
export function Scrim() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const layers = places.flatMap((place) =>
      scrimTones.map((tone) => ({ place, tone, element: root.current?.querySelector<HTMLElement>(`[data-scrim="${place}-${tone}"]`), shown: "" })),
    );
    /** The share of deeper water in the edge's scrim, the rest fog, and where it is going. */
    const edge = { water: 0 };
    let dark: boolean | null = null;
    let tween: gsap.core.Tween | null = null;
    /** The text's scrim: as it stood when the texts changed last, how far it has gone over to the new one's, and as it stands. */
    const text = { from: { fog: 0, water: 0 } satisfies Shades, over: 1, shown: { fog: 0, water: 0 } satisfies Shades };
    let chapter: ChapterId | null = null;
    let change: gsap.core.Tween | null = null;
    const jumped = watchJumps();

    const tick = () => {
      const { position } = store.story;
      const landed = jumped();
      const over = standsOverDark("scale");
      if (over !== dark || landed) {
        const atOnce = dark === null || landed || store.motion === "still";
        dark = over;
        tween?.kill();
        tween = null;
        if (atOnce) edge.water = dark ? 1 : 0;
        else tween = gsap.to(edge, { water: dark ? 1 : 0, duration: motion().duration.set, ease: motion().ease.set });
      }
      const standing = textChapterAt(position);
      if (standing !== chapter || landed) {
        const atOnce = chapter === null || landed || store.motion === "still";
        chapter = standing;
        change?.kill();
        change = null;
        text.from = { ...text.shown };
        text.over = atOnce ? 1 : 0;
        if (!atOnce) change = gsap.to(text, { over: 1, duration: motion().duration.set, ease: motion().ease.set });
      }
      const { wide, width, height } = store.viewport;
      const shape = wide ? "wide" : "portrait";
      const { tone: textTone, strength: textStrength } = scrims[shape][standing];
      const needed = standing === "first-light" && store.motion === "full" ? 1 - (1 - zoomShare(clockworkAt(position, store.interaction.crank, false))) ** 3 : 1;
      const strength = needed * sample(textStrength, position);
      for (const tone of scrimTones) text.shown[tone] = lerp(text.from[tone], tone === textTone ? strength : 0, text.over);
      const overRailing = wide && width / height < layout.railingAspect;
      const outOfEdge = wide && width < layout.cornerWidth;
      const edgeStrength = Math.max(
        sample(edgeScrim[shape], position),
        overRailing ? sample(railingScrim, position) : 0,
        outOfEdge ? sample(cornerScrim, position) : 0,
      );
      for (const layer of layers) {
        if (!layer.element) continue;
        const share = layer.tone === "water" ? edge.water : 1 - edge.water;
        const strength = (layer.place === "text" ? text.shown[layer.tone] : share * edgeStrength).toFixed(3);
        if (strength === layer.shown) continue;
        layer.element.style.opacity = strength;
        layer.shown = strength;
      }
    };
    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
      change?.kill();
    };
  });

  return (
    <div ref={root} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 opacity-0 scene-live:opacity-100">
      {places.flatMap((place) =>
        scrimTones.map((tone) => (
          <div key={`${place}-${tone}`} data-scrim={`${place}-${tone}`} className={`absolute inset-0 opacity-0 ${placeClass[place]} ${toneClass[tone]}`} />
        )),
      )}
    </div>
  );
}
