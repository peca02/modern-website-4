import { palette } from "@/lib/palette";

/** The cursor's colours (docs/ART_DIRECTION.md, Site-wide elements, Cursor): chart-ink over light, lamp over dark, each with a faint halo of the other. */
export type CursorTone = "ink" | "lamp";

const colours: Readonly<Record<CursorTone, readonly [dot: string, halo: string]>> = {
  ink: [palette.chartInk, palette.lamp],
  lamp: [palette.lamp, palette.chartInk],
};

/** CSS pixels: the image's side, the dot's radius, and the halo's width, half of it under the dot, with its opacity. */
const dot = { size: 16, radius: 2.6, halo: 2, opacity: 0.45 } as const;

/**
 * The dot as a value for the CSS property cursor, its middle on the pointer's point. Drawn at the screen's own density and
 * as a bitmap, which every browser takes for a cursor. Client only.
 */
export function cursorDot(tone: CursorTone, density: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(dot.size * density);
  canvas.height = canvas.width;
  // On the processor: on the graphics card the browser would make programs of its own for it (lib/rehearsal.ts).
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return "default";
  const [fill, halo] = colours[tone];
  const middle = dot.size / 2;
  context.scale(density, density);
  context.beginPath();
  context.arc(middle, middle, dot.radius, 0, 2 * Math.PI);
  context.strokeStyle = halo;
  context.lineWidth = dot.halo;
  context.globalAlpha = dot.opacity;
  context.stroke();
  context.fillStyle = fill;
  context.globalAlpha = 1;
  context.fill();
  return `image-set(url("${canvas.toDataURL()}") ${density}x) ${middle} ${middle}`;
}
