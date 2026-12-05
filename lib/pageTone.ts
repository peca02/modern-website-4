import { mixOklab, nightLuminance, relativeLuminance, rgbOf, rgbToCss, type Rgb } from "@/lib/palette";
import { store } from "@/lib/store";

const day = rgbOf("seaFog");
const night = rgbOf("nightWater");

/** The page colour: sea-fog mixed into night-water in OKLab (docs/ART_DIRECTION.md, Page tone and palette). */
export function pageColour(mix: number): Rgb {
  return mixOklab(day, night, mix);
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
