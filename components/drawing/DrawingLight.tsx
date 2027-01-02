"use client";

import { clockworkAt } from "@/lib/build";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { groupBearing, lensFullSpeed, lightStage, seaLights } from "@/lib/light";
import { loadSnapshot } from "@/lib/loadClock";
import { store } from "@/lib/store";

/** Seconds by which the two other lights' rhythms run behind Holdfast's: their flashes then never fall on one of its own. */
const behind = 1.25;

const partsOf = (chapter: string, selector: string) => Array.from(document.querySelectorAll<SVGUseElement>(`[data-drawing="${chapter}"] ${selector}`));

/**
 * The light in the two fallback drawings that move (docs/ART_DIRECTION.md, Variants, Fallback), while the live scene does
 * not show. In First light the tower is dark, its weight at the tube's foot, until the clockwork is wound full, by the
 * visitor or the keeper; then the lens, the beams and the weight under the deck come on over a beat, and go the same way
 * when the story scrolls back above the chapter; at once with reduced motion and after a jump. In Landfall each of the
 * three lights keeps its rhythm (lib/light.ts seaLights), or the question could not be answered, so with reduced motion
 * too; Holdfast's is in step with the header's flare (store.woundAt). The served drawings are lit, as the page without
 * JavaScript shows them. It reads the store every frame through gsap.ticker, never React state. Renders nothing.
 */
export function DrawingLight() {
  useGSAP(() => {
    const within = partsOf("first-light", '[data-lamp="within"]');
    const whileLit = partsOf("first-light", '[data-lamp="lit"]');
    const whileDark = partsOf("first-light", '[data-lamp="dark"]');
    const lights = seaLights.map(({ seen }, k) => ({ seen, parts: partsOf("landfall", `[data-sea-light="${k}"]`), written: 1 }));
    const jumped = watchJumps();
    const lamp = { level: 1 };
    let burning = true;
    let written = 1;
    let hidden = true;
    let tween: gsap.core.Tween | null = null;

    const showLamp = () => {
      const level = Math.round(lamp.level * 1000) / 1000;
      if (level === written) return;
      written = level;
      for (const part of within) part.style.setProperty("--lit", String(level));
      for (const part of whileLit) part.style.opacity = String(level);
      for (const part of whileDark) part.style.opacity = String(1 - level);
    };

    const tick = () => {
      const landed = jumped();
      if (loadSnapshot().scene === "ready") {
        hidden = true;
        return;
      }
      const still = store.motion === "still";
      const atOnce = landed || hidden || still;
      hidden = false;

      const full = lightStage(clockworkAt(store.story.position, store.interaction.crank, still)) === "full";
      if (full !== burning || (atOnce && tween)) {
        burning = full;
        tween?.kill();
        tween = null;
        const level = full ? 1 : 0;
        if (atOnce) lamp.level = level;
        else {
          const { duration, ease } = motion();
          tween = gsap.to(lamp, {
            level,
            duration: duration.beat,
            ease: full ? ease.set : ease.lift,
            onComplete: () => {
              tween = null;
            },
          });
        }
      }
      showLamp();

      const time = gsap.ticker.time - store.woundAt;
      for (const light of lights) {
        const level = Math.round(light.seen(time - behind, lensFullSpeed * time, groupBearing) * 100) / 100;
        if (level === light.written) continue;
        light.written = level;
        for (const part of light.parts) part.style.opacity = String(level);
      }
    };

    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
    };
  });

  return null;
}
