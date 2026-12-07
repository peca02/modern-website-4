/** Keeps the labels that stand on the scene clear of the chapters' text (docs/ART_DIRECTION.md, Layout and framing). */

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
