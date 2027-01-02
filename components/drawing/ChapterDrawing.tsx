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
/** The tallest a drawing may stand for its width to find room across the screen. */
const roomFor = ({ span, room }: Frame) => (room ? `${Number(((span / room) * 100).toFixed(2))}vw` : undefined);
const topOf = (frame: Frame) => frame.middle + frame.span / 2;

function Part({ part, across = 0, height = 0, scale, lit, on, lamp, seaLight }: Placed) {
  const place = across !== 0 || height !== 0 ? `translate(${centimetres(across)} ${-centimetres(height)})` : "";
  return (
    <use
      href={partHref(part)}
      transform={`${place}${scale ? `scale(${scale})` : ""}` || undefined}
      className={on ? shapes[on] : undefined}
      data-lamp={lit ? "within" : lamp}
      data-sea-light={seaLight}
      style={lit ? { "--lit": 1 } : lamp === "dark" ? { opacity: 0 } : undefined}
    />
  );
}

/**
 * A chapter's fallback drawing (docs/ART_DIRECTION.md, Variants, Fallback), in the chapter's stage behind its text: as
 * tall as the screen on a wide one, where it stays while a longer text scrolls past it in ordinary flow, and in a row of
 * its own over the text on portrait and wherever it is `stacked` (drawing-place and drawing-beside in app/globals.css). It shows only where the live scene does not
 * (drawn:), and comes and goes with the chapter's text (components/TextMotion.tsx). Its view box is
 * the wide frame's height, drawn from the tower's axis to both sides; a portrait screen only sets it at another place and
 * size (drawing-frame in app/globals.css), so the drawing stands in the page once. Decorative: the text beside it says
 * what it shows. What moves in two of them is components/drawing/DrawingLight.tsx's.
 */
export function ChapterDrawing({ id, stacked }: Readonly<{ id: ChapterId; stacked: boolean }>) {
  const { layers, wide, portrait } = sheets[id];
  const frame = {
    "--axis": percent(wide.axis),
    "--portrait-axis": percent(portrait.axis),
    "--portrait-height": percent(wide.span / portrait.span),
    "--portrait-top": percent((topOf(portrait) - topOf(wide)) / portrait.span),
  };
  return (
    <div data-drawing={id} aria-hidden="true" className={`drawing-place ${stacked ? "" : "wide:drawing-beside"} pointer-events-none -z-10 hidden drawn:not-data-away:block`}>
      <div className={`drawing-window ${stacked ? "" : "wide:drawing-stays"}`} style={{ "--portrait-room": roomFor(portrait), "--wide-room": roomFor(wide) }}>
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
    </div>
  );
}
