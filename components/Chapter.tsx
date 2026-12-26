import type { ReactNode } from "react";
import { chapterPlacement, type ChapterId, type Placement } from "@/lib/beats";

/** Lines break without leaving a single word on the last one; centred lines break evenly. */
export const placementClass: Readonly<Record<Placement, string>> = {
  side: "col-span-full self-end text-pretty md:col-span-9 wide:col-span-5 wide:self-center",
  centre: "col-span-full items-center self-center text-center text-balance md:col-span-8 md:col-start-3",
  bottom: "col-span-full self-end text-pretty md:col-span-9 wide:col-span-5",
  closing: "col-span-full items-center self-end text-center text-balance md:col-span-8 md:col-start-3",
};

/**
 * The text's colour over the live scene, by what stands behind it (docs/ART_DIRECTION.md, Page tone and palette):
 * chart-ink over fog and sky, lamp over the sea and by night. Without the scene it follows the page (night:).
 */
const overSea = "scene-live:text-lamp";
const textColour: Readonly<Record<ChapterId, string>> = {
  "low-water": "",
  foundation: `${overSea} wide:scene-live:text-chart-ink`,
  courses: overSea,
  shaft: overSea,
  rooms: overSea,
  lantern: overSea,
  climb: overSea,
  night: overSea,
  "first-light": overSea,
  landfall: overSea,
  holdfast: overSea,
};

/** Room under the text: at the bottom of a wide screen it stands clear of the light label below it (lib/textColumns.ts). */
const roomBelow: Readonly<Record<Placement, string>> = {
  side: "py-20",
  centre: "py-20",
  bottom: "py-20 wide:pb-28",
  closing: "py-20",
};

/**
 * A chapter in normal vertical flow. When motion is allowed the scroll driver (components/ScrollStage.tsx) sets
 * data-pinned on the section and makes it as tall as the chapter's scroll, and the in-data-pinned: variant takes its text
 * out of the flow into a stage of one screen, which ScrollTrigger pins from before the chapter until after it: so the
 * text stands in its place on the screen, and comes and goes there (components/TextMotion.tsx). Stages lie over one
 * another round a change, so only a column whose text stands takes the pointer. A jump to the chapter gives the section
 * the focus (lib/jump.ts), without a ring, since it is no control.
 */
export function Chapter({ id, children }: Readonly<{ id: ChapterId; children: ReactNode }>) {
  const placement = chapterPlacement[id];
  return (
    <section id={id} data-chapter={id} tabIndex={-1} aria-labelledby={`${id}-title`} className="relative outline-none">
      <div
        data-stage=""
        className={`grid-page min-h-svh ${roomBelow[placement]} in-data-pinned:pointer-events-none in-data-pinned:absolute in-data-pinned:inset-x-0 in-data-pinned:h-svh in-data-pinned:data-loose:opacity-0`}
      >
        <div
          data-text-column=""
          className={`pointer-events-auto flex flex-col gap-6 data-out:pointer-events-none ${placementClass[placement]} ${textColour[id]}`}
        >
          {children}
        </div>
      </div>
    </section>
  );
}
