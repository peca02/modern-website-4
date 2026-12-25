"use client";

import { useRef } from "react";
import { FlareMark } from "@/components/FlareMark";
import { keyState } from "@/lib/beats";
import { clockworkAt, closingProgress, closingShown, createReadings, readingsAt } from "@/lib/build";
import { lightLabel } from "@/lib/content";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { lightStage, notation } from "@/lib/light";
import { store } from "@/lib/store";
import { clearOfText, columnBoxes, textColumns } from "@/lib/textColumns";

const coursesKey = keyState.courses;
if (coursesKey === undefined) throw new Error("Courses has no key state");
const atKeyState = lightLabel.unlit(readingsAt(coursesKey, 1, createReadings()).aboveHighWater);

/** The label's reading at a winding (lib/light.ts lightStage), with the top's height above high water while unlit. */
function readingAt(wound: number, aboveHighWater: number): string {
  switch (lightStage(wound)) {
    case "unlit":
      return lightLabel.unlit(aboveHighWater);
    case "fixed":
      return lightLabel.fixed(notation.elevation);
    case "flashing":
      return lightLabel.flashing(notation.elevation);
    case "full":
      return lightLabel.full(notation);
  }
}

/**
 * The light label (docs/ART_DIRECTION.md, Visual signature): fixed bottom left like a chart label, the flare mark and
 * the light's reading. It appears when the top of the work clears high water and reads "Unlit" with the top's height
 * above high water, set like the notation's height; scrolling back below that hides it again. In First light it builds
 * up as the light does, from the winding the DOM computes (lib/build.ts clockworkAt), so it follows the crank and the
 * keeper back and forth until the winding is full and stays with the crank's latch: "F W 42m" once the lamp burns,
 * "Fl W 42m" once the lens turns, the full notation at the climax. It also gives way while a chapter's text passes over
 * its place. Hidden from assistive technology: the readings in Courses give the same height, and First light's text
 * the light's rhythm.
 */
export function LightLabel() {
  const root = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLSpanElement>(null);

  useGSAP(() => {
    const element = root.current;
    const readingElement = reading.current;
    if (!element || !readingElement) return;
    const model = createReadings();
    const columns = textColumns();
    const shown = { visible: false, text: atKeyState };
    const jumped = watchJumps();
    let tween: gsap.core.Tween | null = null;

    const tick = () => {
      const landed = jumped();
      const position = store.story.position;
      const still = store.motion === "still";
      const closing = closingShown(closingProgress(position, store.interaction.stone), still);
      const { aboveHighWater } = readingsAt(position, closing, model);
      const visible = aboveHighWater > 0 && clearOfText(element.getBoundingClientRect(), columnBoxes(columns));
      if (visible) {
        const text = readingAt(clockworkAt(position, store.interaction.crank, still), aboveHighWater);
        if (text !== shown.text) {
          readingElement.textContent = text;
          shown.text = text;
        }
      }
      if (visible !== shown.visible || (landed && tween)) {
        shown.visible = visible;
        tween?.kill();
        const autoAlpha = visible ? 1 : 0;
        if (store.motion === "still" || landed) {
          gsap.set(element, { autoAlpha });
          tween = null;
        } else {
          const { duration, ease } = motion();
          tween = gsap.to(element, { autoAlpha, duration: duration.set, ease: visible ? ease.set : ease.lift });
        }
      }
    };

    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
    };
  });

  return (
    <div
      ref={root}
      aria-hidden="true"
      data-light-label=""
      className="pointer-events-none invisible fixed bottom-margin left-margin flex items-center gap-2 opacity-0 scene-live:text-lamp"
    >
      <FlareMark className="h-5 w-auto fill-light" />
      <span ref={reading} className="type-reading">
        {atKeyState}
      </span>
    </div>
  );
}
