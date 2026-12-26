"use client";

import { Fragment, useRef } from "react";
import { keyState } from "@/lib/beats";
import { closingProgress, closingShown, createReadings, readingsAt, type Readings as ModelReadings } from "@/lib/build";
import { readings as copy } from "@/lib/content";
import { gsap, useGSAP } from "@/lib/gsap";
import { store } from "@/lib/store";

const terms = ["top", "stones", "weight", "range"] as const;

type Term = (typeof terms)[number];

function valuesOf(model: ModelReadings): Record<Term, string> {
  return {
    top: copy.top.value(model.aboveHighWater),
    stones: copy.stones.value(model.stones),
    weight: copy.weight.value(model.weight),
    range: copy.range.value(model.range),
  };
}

const coursesKey = keyState.courses;
if (coursesKey === undefined) throw new Error("Courses has no key state");

/** What the page reads without JavaScript: the readings at Courses' key state, with the closing stone set. */
const atKeyState = valuesOf(readingsAt(coursesKey, 1, createReadings()));

/**
 * The readings in Courses (docs/ART_DIRECTION.md, The lighthouse model): the top's height against high water, the
 * stones set, the granite laid and the geographic range of a light at the top, all from the model at the story's
 * position with the closing stone as the scene shows it. Written on gsap.ticker, and only when a value's text changes.
 * Not a live region: the values change on every scrolled frame, and a screen reader reads them where they stand.
 */
export function Readings() {
  const list = useRef<HTMLDListElement>(null);

  useGSAP(() => {
    const listElement = list.current;
    if (!listElement) return;
    const elements = terms.map((term) => listElement.querySelector<HTMLElement>(`[data-reading="${term}"]`));
    const model = createReadings();
    const shown: Record<Term, string> = { ...atKeyState };
    const tick = () => {
      const position = store.story.position;
      const closing = closingShown(closingProgress(position, store.interaction.stone), store.motion === "still");
      const next = valuesOf(readingsAt(position, closing, model));
      terms.forEach((term, index) => {
        const element = elements[index];
        if (!element || next[term] === shown[term]) return;
        element.textContent = next[term];
        shown[term] = next[term];
      });
    };
    gsap.ticker.add(tick);
    tick();
    return () => gsap.ticker.remove(tick);
  });

  return (
    <dl ref={list} data-text="surface" className="type-reading grid-readings">
      {terms.map((term) => (
        <Fragment key={term}>
          <dt>{copy[term].term}</dt>
          <dd data-reading={term}>{atKeyState[term]}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
