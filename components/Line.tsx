import { Moment } from "@/components/Moment";
import { isMomentId, moments, timeOfDay } from "@/lib/beats";
import { lines, type LineCopy, type LineId } from "@/lib/content";
import { figures } from "@/lib/figures";
import { clockTime } from "@/lib/hours";

const kindClass: Readonly<Record<LineCopy["kind"], string>> = {
  text: "type-body",
  log: "type-log",
};

/** A figure and its unit stay on one row. */
const withUnits = (text: string) => text.replace(/(\d) (?=(?:m|t)\b)/g, "$1\u00A0");

/** One line of a chapter's text in its own voice and type class; a line with a moment shows only then, and a log line gives the story's hour at its start. A `shaded` line carries a soft shade of its own on nearly square wide screens, where foam passes behind it. */
export function Line({ id, shaded = false }: Readonly<{ id: LineId; shaded?: boolean }>) {
  const { kind, text }: LineCopy = lines[id];
  const moment = isMomentId(id) ? id : null;
  const hour = kind === "log" && moment ? clockTime(timeOfDay(moments[moment][0])) : null;
  const words = withUnits(text(figures));
  // The climb's lines come from the depth and pass the camera (components/TextMotion.tsx); every other text fades.
  const comes = id.startsWith("climb-") ? "depth" : "";
  const line = (
    <p data-text={comes} className={`${kindClass[kind]} max-w-measure ${shaded ? "near-square:scene-live:shade-text" : ""}`}>
      {hour && <time dateTime={hour}>{hour}</time>}
      {hour ? `. ${words}` : words}
    </p>
  );
  return moment ? <Moment id={moment}>{line}</Moment> : line;
}
