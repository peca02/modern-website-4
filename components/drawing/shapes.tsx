import type { ReactNode } from "react";
import { looks, type Fill, type Pen, type Stroke } from "@/components/drawing/looks";
import { library, type Look } from "@/lib/drawing/library";
import { fineScale } from "@/lib/drawing/trace";
import { mixOklab, rgbOf, rgbToCss } from "@/lib/palette";

/** How wide a picture's pens are, in the drawing's centimetres. */
export type Pens = Partial<Readonly<Record<Pen, number>>>;

const parts = new Map(library);
const page = rgbOf("seaFog");
const ink = rgbOf("chartInk");
const centimetres = (metres: number) => Math.round(metres * 100);

/** The colour on the day page behind a class of looks.ts, mixed as app/globals.css mixes it. */
function colourOf(name: Fill | Stroke): string {
  if (name === "fill-page") return rgbToCss(page);
  if (name === "fill-current" || name === "stroke-current") return rgbToCss(ink);
  const share = /^(?:tone|ink)-(\d+)$/.exec(name)?.[1];
  if (!share) throw new Error(`a picture has no colour for ${name}`);
  return rgbToCss(mixOklab(page, ink, Number(share) / 100));
}

/** `scale`: how much larger the path's own units make a pen's width. */
function paintOf(look: Look, pens: Pens, scale = 1) {
  const { fill, stroke, pen, fillLight, strokeLight } = looks[look];
  if (fillLight || strokeLight) throw new Error(`a picture has no gradient, with which ${look} is drawn`);
  const filled = fill ? colourOf(fill) : "none";
  if (!stroke) return { fill: filled };
  const width = pen && pens[pen];
  if (!width) throw new Error(`a picture has no ${pen ?? "pen"}, with which ${look} is drawn`);
  return { fill: filled, stroke: colourOf(stroke), strokeWidth: width * scale };
}

/**
 * A part of the drawings' library by day, as plain shapes for a picture that knows neither classes nor CSS variables nor
 * a pen that keeps its width (next/og, app/opengraph-image.tsx). `outlined` is the look another part gives to an outline
 * without one of its own. The lamp is dark, so what only its light shows is left out.
 */
export function shapesOf(id: string, pens: Pens, outlined?: Look): ReactNode[] {
  const layers = parts.get(id);
  if (!layers) throw new Error(`the drawings have no part ${id}`);
  return layers.map((layer, i) => {
    const look = layer.look ?? outlined;
    if (layer.kind === "part") {
      const place = `${layer.across ? `translate(${centimetres(layer.across)} 0)` : ""}${layer.mirrored ? "scale(-1 1)" : ""}`;
      return (
        <g key={i} transform={place || undefined}>
          {shapesOf(layer.part, pens, look)}
        </g>
      );
    }
    if (!look) throw new Error(`nothing draws an outline of the part ${id}`);
    if (looks[look].opacity === "opacity-lit") return null;
    if (layer.kind === "circle") return <circle key={i} cy={-centimetres(layer.height)} r={centimetres(layer.radius)} {...paintOf(look, pens)} />;
    if (layer.fine) return <path key={i} d={layer.path} transform={`scale(${fineScale})`} {...paintOf(look, pens, 1 / fineScale)} />;
    return <path key={i} d={layer.path} {...paintOf(look, pens)} />;
  });
}
