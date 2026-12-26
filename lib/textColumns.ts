/** Keeps the labels that stand on the scene clear of the chapters' text and the header (docs/ART_DIRECTION.md, Layout and framing). */

import { isChapterId, textShareAt, type ChapterId } from "@/lib/beats";
import { store } from "@/lib/store";
import { chapterStands } from "@/lib/texts";

export type Box = { left: number; top: number; right: number; bottom: number };

/** What a label stays clear of: a chapter's text column, only while that text stands, or something that always does. */
export type Obstacle = { readonly element: HTMLElement; readonly chapter: ChapterId | null };

/** Room a label keeps from any text column and from the header, CSS pixels. */
const columnRoom = 16;

function obstacles(selector: string): Obstacle[] {
  return Array.from(document.querySelectorAll<HTMLElement>(selector), (element) => {
    const id = element.closest<HTMLElement>("section[data-chapter]")?.dataset.chapter;
    return { element, chapter: isChapterId(id) ? id : null };
  });
}

/** Every chapter's text column (components/Chapter.tsx data-text-column) and the footer's, in page order. Client only. */
export function textColumns(): Obstacle[] {
  return obstacles("[data-text-column]");
}

/** What a label on the scene stays clear of: the text columns and the header's elements; one that does not show on this screen has an empty box. Client only. */
export function labelObstacles(): Obstacle[] {
  return obstacles("[data-text-column], [data-header-element]");
}

/** Where the columns whose text stands (or a label's obstacles) are on screen now; read them all before writing to the DOM, so layout runs once. */
export function columnBoxes(columns: readonly Obstacle[]): Box[] {
  return columns.filter(({ chapter }) => chapter === null || chapterStands(chapter)).map(({ element }) => element.getBoundingClientRect());
}

/** Whether a box stands at least columnRoom away from every column. */
export function clearOfText(box: Box, boxes: readonly Box[]): boolean {
  return boxes.every(
    (column) =>
      box.left >= column.right + columnRoom ||
      box.right <= column.left - columnRoom ||
      box.top >= column.bottom + columnRoom ||
      box.bottom <= column.top - columnRoom,
  );
}

/**
 * Writes the vertical extent of the columns on screen into store.text, each with its share, for the scene, which must
 * not read layout in its own frame. Run once a frame on gsap.ticker; it reuses the store's spans.
 */
export function writeTextSpans(columns: readonly Obstacle[]): void {
  const { spans } = store.text;
  const { height } = store.viewport;
  let count = 0;
  for (const { element, chapter } of columns) {
    const share = chapter === null || store.motion === "still" ? 1 : textShareAt(chapter, store.story.position);
    if (share <= 0) continue;
    const { top, bottom } = element.getBoundingClientRect();
    const span = spans[count];
    if (bottom <= 0 || top >= height || bottom <= top || !span) continue;
    span.top = top;
    span.bottom = bottom;
    span.share = share;
    count += 1;
  }
  store.text.count = count;
}
