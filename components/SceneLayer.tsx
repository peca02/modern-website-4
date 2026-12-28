"use client";

import { useRef } from "react";
import dynamic from "next/dynamic";
import { scrims, textChapterAt, type ScrimTone } from "@/lib/beats";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { markLoaded } from "@/lib/loadClock";
import { store } from "@/lib/store";

const Scene = dynamic(
  () =>
    import("@/scene/Scene").then((module) => {
      markLoaded("code");
      return module.Scene;
    }),
  { ssr: false },
);

/** How long before the story reaches a part that is not ready the canvas starts to be covered, in story units. */
const coverAhead = 0.1;

/**
 * The fixed, decorative canvas layer behind the DOM, outside the smooth-scroll wrapper; shown once the scene is ready. On a
 * first visit the parts the story needs later are still being compiled behind it (scene/Readiness.tsx): a visitor who gets
 * there before they are done sees one even colour behind the text, that of its scrim (lib/beats.ts scrims: the page's fog
 * or deeper water), instead of a scene that lacks something, and the scene fades in as soon as it is whole.
 */
export function SceneLayer() {
  const canvas = useRef<HTMLDivElement>(null);
  const water = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const element = canvas.current;
    const ground = water.current;
    if (!element || !ground) return;
    const jumped = watchJumps();
    /** The tone the canvas was last covered in, which stays under it. */
    let tone: ScrimTone = "fog";
    const tick = () => {
      const atOnce = jumped() || store.motion === "still";
      const { parts, story, viewport } = store;
      const cover = story.position >= parts.until - coverAhead ? scrims[viewport.wide ? "wide" : "portrait"][textChapterAt(story.position)].tone : null;
      if (cover === parts.cover) return;
      const { duration, ease } = motion();
      if (cover !== null && cover !== tone) {
        tone = cover;
        gsap.to(ground, { opacity: tone === "water" ? 1 : 0, duration: atOnce || parts.cover === null ? 0 : duration.set, ease: ease.set, overwrite: true });
      }
      if (cover === null || parts.cover === null) {
        gsap.to(element, {
          opacity: cover === null ? 1 : 0,
          duration: atOnce ? 0 : duration.set,
          ease: ease.set,
          overwrite: true,
          clearProps: cover === null ? "opacity" : "",
        });
      }
      parts.cover = cover;
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  });

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 opacity-0 scene-live:opacity-100">
      <div ref={water} className="absolute inset-0 bg-night-water opacity-0" />
      <div ref={canvas} className="absolute inset-0">
        <Scene />
      </div>
    </div>
  );
}
