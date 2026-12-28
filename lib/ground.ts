import { darkGrounds, type FixedElement } from "@/lib/beats";
import { store } from "@/lib/store";

/** Whether the sea or the night stands behind a fixed element of the header now (lib/beats.ts darkGrounds), or deeper water covers a scene that lacks a part. */
export function standsOverDark(element: FixedElement): boolean {
  const { position } = store.story;
  if (store.parts.cover !== null) return store.parts.cover === "water";
  return darkGrounds[store.viewport.wide ? "wide" : "portrait"][element].some(([from, to]) => position >= from && position < to);
}

/**
 * Whether a fixed element takes the lamp colour (docs/ART_DIRECTION.md, Page tone and palette). Under the closed fog of a
 * jump it stands on the page colour and follows the page instead.
 */
export function takesLamp(element: FixedElement): boolean {
  return store.jump.fog > 0.5 ? store.page.night : standsOverDark(element);
}
