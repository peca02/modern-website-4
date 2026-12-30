import { darkGrounds, type FixedElement, type SeenGround } from "@/lib/beats";
import { nightLuminance, relativeLuminance } from "@/lib/palette";
import { store } from "@/lib/store";

/** Whether the sea or the night stands behind a fixed element of the header now, or whether that part of the frame is dark (lib/beats.ts darkGrounds). */
export function standsOverDark(element: FixedElement | SeenGround): boolean {
  const { position } = store.story;
  return darkGrounds[store.viewport.wide ? "wide" : "portrait"][element].some(([from, to]) => position >= from && position < to);
}

/**
 * Whether a fixed element takes the lamp colour (docs/ART_DIRECTION.md, Page tone and palette). Under the closed fog of a
 * jump it stands on the page colour and follows the page instead.
 */
export function takesLamp(element: FixedElement): boolean {
  return store.jump.fog > 0.5 ? store.page.night : standsOverDark(element);
}

/** As far across a wide screen the text's scrim (app/globals.css mask-text-side) makes a bright sky dark. */
const scrimReach = 0.42;

/** What carries a colour chosen for what stands behind it: the texts' columns, the header and the phones' list. */
const coloured = "[data-text-column], header a, header button, header nav";

function isLight(element: Element): boolean {
  const [r = 0, g = 0, b = 0] = getComputedStyle(element).color.match(/[\d.]+/g)?.map(Number) ?? [];
  return relativeLuminance([r / 255, g / 255, b / 255]) > nightLuminance;
}

/**
 * Whether the pointer stands over something dark, so its cursor takes the lamp colour (components/Cursor.tsx): over a text
 * or the header it follows their colour; under the closed fog of a jump the page's; elsewhere the scene's own ground, the
 * reef, the sky above the horizon or the sea below it.
 */
export function pointsAtDark(under: Element | null): boolean {
  const text = under?.closest(coloured);
  if (text) return isLight(text);
  if (store.jump.fog > 0.5) return store.page.night;
  const { pointer, viewport, horizon } = store;
  if (pointer.overReef) return true;
  if (pointer.y >= horizon) return standsOverDark("sea");
  const shaded = viewport.wide && pointer.x < scrimReach * viewport.width && standsOverDark("sea");
  return shaded || standsOverDark("sky");
}
