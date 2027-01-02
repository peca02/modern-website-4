import { partHref } from "@/components/drawing/DrawingLibrary";
import type { ChapterId } from "@/lib/beats";
import { sheets, type Fade, type Frame, type Placed } from "@/lib/drawing/sheets";

const fades: Readonly<Record<Fade, string>> = {
  text: "mask-drawing-foot wide:mask-drawing-text",
  both: "mask-drawing-foot wide:mask-drawing-both",
  offing: "mask-drawing-offing",
  calm: "mask-drawing-calm",
  foot: "mask-drawing-foot wide:mask-none",
};

const shapes = { wide: "hidden wide:inline", portrait: "wide:hidden" } as const;

const centimetres = (metres: number) => Math.round(metres * 100);
const percent = (share: number) => `${Number((share * 100).toFixed(2))}%`;
const topOf = (frame: Frame) => frame.middle + frame.span / 2;

function Part({ part, across = 0, height = 0, scale, lit, on }: Placed) {
  const place = across !== 0 || height !== 0 ? `translate(${centimetres(across)} ${-centimetres(height)})` : "";
  return (
    <use
      href={partHref(part)}
      transform={`${place}${scale ? `scale(${scale})` : ""}` || undefined}
      className={on ? shapes[on] : undefined}
      style={lit ? { "--lit": 1 } : undefined}
    />
  );
}

/**
 * A chapter's fallback drawing, filling the box it stands in (docs/ART_DIRECTION.md, Variants, Fallback). Its view box is
 * the wide frame's height, drawn from the tower's axis to both sides; a portrait screen only sets it at another place and
 * size (drawing-frame in app/globals.css), so the drawing stands in the page once. Decorative: the text beside it says
 * what it shows.
 */
export function ChapterDrawing({ id }: Readonly<{ id: ChapterId }>) {
  const { layers, wide, portrait } = sheets[id];
  const frame = {
    "--axis": percent(wide.axis),
    "--portrait-axis": percent(portrait.axis),
    "--portrait-height": percent(wide.span / portrait.span),
    "--portrait-top": percent((topOf(portrait) - topOf(wide)) / portrait.span),
  };
  return (
    <div data-drawing={id} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {layers.map(({ fade, parts }, i) => (
        <div key={i} className={`absolute inset-0 ${fade ? fades[fade] : ""}`}>
          <svg
            viewBox={`0 ${-centimetres(topOf(wide))} 1 ${centimetres(wide.span)}`}
            preserveAspectRatio="xMinYMin meet"
            focusable="false"
            className="drawing-frame"
            style={frame}
          >
            {parts.map((placed, k) => (
              <Part key={k} {...placed} />
            ))}
          </svg>
        </div>
      ))}
    </div>
  );
}
