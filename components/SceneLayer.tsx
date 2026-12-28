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

/**
 * How long before the story reaches a part that is not ready the canvas is covered: in story units, and in seconds of the
 * scroll as it runs, so a fast one never sees the scene without it. It is uncovered only where there is more to see, so the
 * scene never flashes up between two missing parts.
 */
const covers = { ahead: 0.1, seconds: 0.5 } as const;
const uncovers = { ahead: 0.2, seconds: 2 } as const;

/**
 * The fixed, decorative canvas layer behind the DOM, outside the smooth-scroll wrapper; shown once the scene is ready. The
 * parts the story needs later are still being made ready behind it (scene/Readiness.tsx): a visitor who gets there before
 * they are sees one even colour behind the text, that of its scrim (lib/beats.ts scrims: the page's fog or deeper water),
 * instead of a scene that lacks something, and the scene fades in as soon as it is whole.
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
    let last = store.story.position;
    const tick = (_time: number, deltaTime: number) => {
      const landed = jumped();
      const atOnce = landed || store.motion === "still";
      const { parts, story, viewport } = store;
      const speed = landed || deltaTime <= 0 ? 0 : Math.max(0, story.position - last) / (deltaTime / 1000);
      last = story.position;
      const { ahead, seconds } = parts.cover === null ? covers : uncovers;
      const next = story.position + ahead + speed * seconds >= parts.until ? scrims[viewport.wide ? "wide" : "portrait"][textChapterAt(story.position)].tone : null;
      if (next === parts.cover) return;
      const { duration, ease } = motion();
      if (next !== null && next !== tone) {
        tone = next;
        gsap.to(ground, { opacity: tone === "water" ? 1 : 0, duration: atOnce || parts.cover === null ? 0 : duration.set, ease: ease.set, overwrite: true });
      }
      if (next === null || parts.cover === null) {
        gsap.to(element, {
          opacity: next === null ? 1 : 0,
          duration: atOnce ? 0 : duration.set,
          ease: ease.set,
          overwrite: true,
          clearProps: next === null ? "opacity" : "",
        });
      }
      parts.cover = next;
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
