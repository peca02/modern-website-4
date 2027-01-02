import { at, nightMix, timeOfDay, type ChapterId } from "@/lib/beats";
import { mixOklab, nightLuminance, relativeLuminance, rgbOf, rgbToCss, type Rgb } from "@/lib/palette";
import { store } from "@/lib/store";

const day = rgbOf("seaFog");
const night = rgbOf("nightWater");

/** The page colour: sea-fog mixed into night-water in OKLab (docs/ART_DIRECTION.md, Page tone and palette). */
export function pageColour(mix: number): Rgb {
  return mixOklab(day, night, mix);
}

/** Where in each chapter the page without JavaScript takes its hour: late enough for Lantern and lens to stand in the dusk. */
const groundAt = 0.7;

/**
 * A chapter's ground in the page without JavaScript, which goes into the night with its chapters (docs/ART_DIRECTION.md,
 * Variants, Fallback), each on one even colour: that colour, and whether its text takes the night's ink.
 */
export function chapterGround(chapter: ChapterId): { readonly colour: string; readonly night: boolean } {
  const rgb = pageColour(nightMix(timeOfDay(at(chapter, groundAt))));
  return { colour: rgbToCss(rgb), night: relativeLuminance(rgb) < nightLuminance };
}

let lastColour = "";
let lastNight: boolean | null = null;

/** Writes --color-page and the night switch on <html>, only when they change. */
export function applyPageTone(mix: number): void {
  const rgb = pageColour(mix);
  const colour = rgbToCss(rgb);
  const isNight = relativeLuminance(rgb) < nightLuminance;
  const html = document.documentElement;
  if (colour !== lastColour) {
    html.style.setProperty("--color-page", colour);
    lastColour = colour;
  }
  if (isNight !== lastNight) {
    html.toggleAttribute("data-night", isNight);
    lastNight = isNight;
  }
  store.page.mix = mix;
  store.page.night = isNight;
  store.page.colour = rgb;
}
