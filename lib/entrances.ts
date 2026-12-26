import type { ChapterId } from "@/lib/beats";
import type { LineCopy, LineId } from "@/lib/content";

/**
 * How each text enters and leaves (docs/ART_DIRECTION.md, Motion language, Entrances), given to the page as data-text and
 * played by components/TextMotion.tsx: course, for what stands (roman), row after row like laid stone; surface, for what
 * moves (italic), up from below a waterline; depth, for the climb's log, past the camera; flash, once the light is lit,
 * as a beam passes over the text.
 */
export const entrances = ["course", "surface", "depth", "flash"] as const;

export type Entrance = (typeof entrances)[number];

export function isEntrance(value: string | undefined): value is Entrance {
  return entrances.some((entrance) => entrance === value);
}

/** Texts that come once the light is lit. */
const byFlash: ReadonlySet<ChapterId | LineId> = new Set<ChapterId | LineId>(["rhythm", "landfall", "offing", "holdfast", "calm"]);

export function titleEntrance(chapter: ChapterId): Entrance {
  return byFlash.has(chapter) ? "flash" : "course";
}

/** A title that leaves another way than it came: the climb's passes the camera as the eye goes in at the door. */
export function titleExit(chapter: ChapterId): Entrance {
  return chapter === "climb" ? "depth" : titleEntrance(chapter);
}

export function lineEntrance(id: LineId, kind: LineCopy["kind"]): Entrance {
  if (byFlash.has(id)) return "flash";
  if (kind === "text") return "course";
  return id.startsWith("climb-") ? "depth" : "surface";
}
