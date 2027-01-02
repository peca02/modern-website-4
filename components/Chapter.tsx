import type { ReactNode } from "react";
import { ChapterDrawing } from "@/components/drawing/ChapterDrawing";
import { chapterIds, chapterPlacement, type ChapterId, type Placement } from "@/lib/beats";
import { chapterGround } from "@/lib/pageTone";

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
 * With a fallback drawing the text stands clear of it: in a row under it on portrait, and on a wide screen too where it
 * stands low in the frame (stacked); the climb's, which stands in the middle of the live scene, on the left like the others.
 */
const clearOfDrawing: Readonly<Record<Placement, { readonly stage: string; readonly text: string }>> = {
  side: { stage: "drawn:drawing-rows wide:drawn:grid-rows-none", text: "drawn:row-start-2 wide:drawn:row-start-auto" },
  centre: {
    stage: "drawn:drawing-rows wide:drawn:grid-rows-none",
    text: "drawn:row-start-2 drawn:items-start drawn:text-left drawn:text-pretty md:drawn:col-start-1 wide:drawn:row-start-auto wide:drawn:col-span-5",
  },
  bottom: { stage: "drawn:drawing-rows", text: "drawn:row-start-2" },
  closing: { stage: "drawn:drawing-rows", text: "drawn:row-start-2" },
};

/**
 * A chapter in normal vertical flow. When motion is allowed the scroll driver (components/ScrollStage.tsx) sets
 * data-pinned on the section, and the in-data-pinned: variant takes its text out of the flow into a stage of one screen,
 * fixed on it: so nothing moves the text while the page scrolls, and it comes and goes in its place
 * (components/TextMotion.tsx). The stages lie over one another, so only a column whose text stands takes the pointer. A
 * jump to the chapter gives the section the focus (lib/jump.ts), without a ring, since it is no control. Where the live
 * scene does not show, the chapter's drawing stands behind its text (drawn:, app/globals.css). Without JavaScript each
 * chapter has its own even ground, by its hour, and where the next one's differs a band of its own after the chapter
 * takes the one colour over into the other, so it never changes behind a text or a drawing (unscripted:).
 */
export function Chapter({ id, children }: Readonly<{ id: ChapterId; children: ReactNode }>) {
  const placement = chapterPlacement[id];
  const { colour, night } = chapterGround(id);
  const next = chapterIds[chapterIds.indexOf(id) + 1];
  const nextColour = next ? chapterGround(next).colour : colour;
  return (
    <section
      id={id}
      data-chapter={id}
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      className={`relative outline-none unscripted:own-ground ${night ? "unscripted:text-lamp" : ""}`}
      style={{ "--ground": colour, "--ground-next": nextColour }}
    >
      <div
        data-stage=""
        className={`grid-page isolate min-h-svh unscripted:relative ${clearOfDrawing[placement].stage} ${roomBelow[placement]} in-data-pinned:pointer-events-none in-data-pinned:fixed in-data-pinned:inset-x-0 in-data-pinned:top-0 in-data-pinned:h-svh`}
      >
        <ChapterDrawing id={id} stacked={placement === "bottom" || placement === "closing"} />
        <div
          data-text-column=""
          className={`pointer-events-auto flex flex-col gap-6 data-out:pointer-events-none ${placementClass[placement]} ${clearOfDrawing[placement].text} ${textColour[id]}`}
        >
          {children}
        </div>
      </div>
      {nextColour !== colour && <div data-passage="" className="hidden h-48 ground-passage unscripted:block" />}
    </section>
  );
}
