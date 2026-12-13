/** Keeps the labels that stand on the scene clear of the chapters' text (docs/ART_DIRECTION.md, Layout and framing). */

import { store } from "@/lib/store";

export type Box = { left: number; top: number; right: number; bottom: number };

/** Room a label keeps from any text column, CSS pixels. */
const columnRoom = 16;

/** Every chapter's text column (components/Chapter.tsx data-text-column), in page order. Client only. */
export function textColumns(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>("[data-text-column]"));
}

/** Where the columns stand on screen now; read them all before writing to the DOM, so layout runs once. */
export function columnBoxes(columns: readonly HTMLElement[]): Box[] {
  return columns.map((column) => column.getBoundingClientRect());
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
 * Writes the vertical extent of the columns that stand on screen into store.text, for the scene, which must not
 * read layout in its own frame. Run once a frame on gsap.ticker; it reuses the store's spans.
 */
export function writeTextSpans(columns: readonly HTMLElement[]): void {
  const { spans } = store.text;
  const height = store.viewport.height;
  let count = 0;
  for (const column of columns) {
    const { top, bottom } = column.getBoundingClientRect();
    const span = spans[count];
    if (bottom <= 0 || top >= height || bottom <= top || !span) continue;
    span.top = top;
    span.bottom = bottom;
    count += 1;
  }
  store.text.count = count;
}
