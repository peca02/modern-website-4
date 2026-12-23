"use client";

import { useRef, type ReactNode } from "react";
import { thresholds } from "@/lib/beats";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { store } from "@/lib/store";

/**
 * Holdfast's log line (docs/ART_DIRECTION.md, Signature moments 7): it says that the storm has passed, so with full
 * motion it shows only from the calm on (lib/beats.ts thresholds.calm) and goes again on scrolling back. Rendered
 * visible, so it stands without JavaScript and with reduced motion. Hidden by opacity alone: it keeps its place, so the
 * title above it never moves, and a screen reader reads it in its order at any time. It reads the store every frame
 * through gsap.ticker, never React state.
 */
export function CalmLine({ children }: Readonly<{ children: ReactNode }>) {
  const line = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const element = line.current;
    if (!element) return;
    let shown: boolean | null = null;
    let tween: gsap.core.Tween | null = null;

    const tick = () => {
      const still = store.motion === "still";
      const visible = still || store.story.position >= thresholds.calm;
      if (visible === shown) return;
      const first = shown === null;
      shown = visible;
      tween?.kill();
      tween = null;
      const opacity = visible ? 1 : 0;
      if (first || still) {
        gsap.set(element, { opacity });
        return;
      }
      const { duration, ease } = motion();
      tween = gsap.to(element, { opacity, duration: duration.set, ease: visible ? ease.set : ease.lift });
    };

    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
    };
  });

  return (
    <div ref={line} data-calm-line="">
      {children}
    </div>
  );
}
