"use client";

import { useRef, type ReactNode } from "react";
import { moments, type MomentId } from "@/lib/beats";
import { clockworkAt } from "@/lib/build";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { store } from "@/lib/store";

const woundFull = () => clockworkAt(store.story.position, store.interaction.crank, store.motion === "still") >= 100;

/** Moments that follow the winding inside their span: First light's text changes at the climax. */
const shownWhile: Partial<Record<MomentId, () => boolean>> = {
  winding: () => !woundFull(),
  rhythm: woundFull,
};

/**
 * Shows its children only while the scene shows what they speak of (docs/ART_DIRECTION.md, Layout and framing):
 * inside their span of the story (lib/beats.ts moments), coming in over the set duration a beat after the line they
 * may take over from has left. Rendered visible, so they stand without JavaScript and with reduced motion, where every
 * line shows. After a jump it shows or hides at once, under the fog. Hidden by opacity alone: they keep their place, so nothing round them moves, and a screen reader reads
 * them in their order at any time. It reads the store every frame through gsap.ticker, never React state.
 */
export function Moment({ id, children }: Readonly<{ id: MomentId; children: ReactNode }>) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const element = root.current;
    if (!element) return;
    const [from, to] = moments[id];
    const inState = shownWhile[id];
    const jumped = watchJumps();
    let shown: boolean | null = null;
    let tween: gsap.core.Tween | null = null;

    const tick = () => {
      const landed = jumped();
      const still = store.motion === "still";
      const position = store.story.position;
      const visible = still || (position >= from && position < to && (!inState || inState()));
      if (visible === shown && !(landed && tween)) return;
      const first = shown === null;
      shown = visible;
      tween?.kill();
      tween = null;
      const opacity = visible ? 1 : 0;
      if (first || still || landed) {
        gsap.set(element, { opacity });
        return;
      }
      const { duration, ease } = motion();
      tween = visible
        ? gsap.to(element, { opacity, duration: duration.set, delay: duration.beat, ease: ease.set })
        : gsap.to(element, { opacity, duration: duration.beat, ease: ease.lift });
    };

    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
    };
  });

  return (
    <div ref={root} data-moment={id}>
      {children}
    </div>
  );
}
