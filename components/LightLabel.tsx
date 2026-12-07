"use client";

import { useRef } from "react";
import { FlareMark } from "@/components/FlareMark";
import { keyState } from "@/lib/beats";
import { closingProgress, closingShown, createReadings, readingsAt } from "@/lib/build";
import { lightLabel } from "@/lib/content";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { store } from "@/lib/store";
import { clearOfText, columnBoxes, textColumns } from "@/lib/textColumns";

const coursesKey = keyState.courses;
if (coursesKey === undefined) throw new Error("Courses has no key state");
const atKeyState = lightLabel.unlit(readingsAt(coursesKey, 1, createReadings()).aboveHighWater);

/**
 * The light label (docs/ART_DIRECTION.md, Visual signature): fixed bottom left like a chart label, the flare mark and
 * the light's reading. It appears when the top of the work clears high water and reads "Unlit" with the top's height
 * above high water, set like the notation's height; scrolling back below that hides it again. It also gives way while
 * a chapter's text passes over its place. Hidden from assistive technology: the readings in Courses give the same height.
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
    let tween: gsap.core.Tween | null = null;

    const tick = () => {
      const position = store.story.position;
      const closing = closingShown(closingProgress(position, store.interaction.stone), store.motion === "still");
      const { aboveHighWater } = readingsAt(position, closing, model);
      const visible = aboveHighWater > 0 && clearOfText(element.getBoundingClientRect(), columnBoxes(columns));
      if (visible) {
        const text = lightLabel.unlit(aboveHighWater);
        if (text !== shown.text) {
          readingElement.textContent = text;
          shown.text = text;
        }
      }
      if (visible !== shown.visible) {
        shown.visible = visible;
        tween?.kill();
        const autoAlpha = visible ? 1 : 0;
        if (store.motion === "still") {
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
      className="pointer-events-none invisible fixed bottom-margin left-margin flex items-center gap-2 opacity-0"
    >
      <FlareMark className="h-5 w-auto fill-light" />
      <span ref={reading} className="type-reading">
        {atKeyState}
      </span>
    </div>
  );
}
