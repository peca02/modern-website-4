export const palette = {
  seaFog: "#D3DBDD",
  chartInk: "#15283A",
  granite: "#6F7779",
  nightWater: "#0D2233",
  lamp: "#F2E6CC",
  light: "#CC3478",
} as const;

export type PaletteName = keyof typeof palette;

/** sRGB channels in 0–1. */
export type Rgb = readonly [number, number, number];
export type Oklab = readonly [number, number, number];

/** Minimum contrast for each pair in the palette table (docs/ART_DIRECTION.md). */
export const contrastPairs: ReadonlyArray<readonly [PaletteName, PaletteName, number]> = [
  ["chartInk", "seaFog", 4.5],
  ["lamp", "nightWater", 4.5],
  ["light", "seaFog", 3],
  ["light", "nightWater", 3],
];

export function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export function rgbOf(name: PaletteName): Rgb {
  return hexToRgb(palette[name]);
}

export function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

export function linearToSrgb(channel: number): number {
  const c = Math.min(Math.max(channel, 0), 1);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
}

export function rgbToOklab(rgb: Rgb): Oklab {
  const [r, g, b] = rgb.map(srgbToLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabToRgb(lab: Oklab): Rgb {
  const [L, a, b] = lab;
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

export function mixOklab(from: Rgb, to: Rgb, t: number): Rgb {
  const a = rgbToOklab(from);
  const b = rgbToOklab(to);
  return oklabToRgb([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
}

export function relativeLuminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function rgbToCss(rgb: Rgb): string {
  const [r, g, b] = rgb.map((c) => Math.round(Math.min(Math.max(c, 0), 1) * 255));
  return `rgb(${r} ${g} ${b})`;
}

/**
 * The page luminance at which chart-ink and lamp have equal contrast (about 0.19).
 * Below it the text pair switches to lamp (the night: variant).
 */
export const nightLuminance =
  Math.sqrt((relativeLuminance(rgbOf("lamp")) + 0.05) * (relativeLuminance(rgbOf("chartInk")) + 0.05)) - 0.05;
