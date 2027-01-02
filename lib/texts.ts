import { chapterIds, moments, textChapterAt, textSpan, type ChapterId, type MomentId } from "@/lib/beats";
import { clockworkAt } from "@/lib/build";
import { store } from "@/lib/store";

/**
 * Which texts stand now (docs/ART_DIRECTION.md, Layout and framing). While the chapters are pinned one chapter's text
 * stands at a time, in its place on the screen, and in it only the lines whose moment it is; with reduced motion and on
 * short screens the page is ordinary flow, where every text stands. Client only.
 */

const woundFull = () => clockworkAt(store.story.position, store.interaction.crank, store.motion === "still") >= 100;

/** Moments that follow the winding inside their span: First light's text changes at the climax. */
const shownWhile: Partial<Record<MomentId, () => boolean>> = {
  winding: () => !woundFull(),
  rhythm: woundFull,
};

const within = ([from, to]: readonly [from: number, to: number]) => store.story.position >= from && store.story.position < to;

export function chapterStands(chapter: ChapterId): boolean {
  return store.motion === "still" || within(textSpan(chapter));
}

/** Whether a chapter's fallback drawing stands: as long as its text does, and the last one's to the story's end, behind the footer. */
export function drawingStands(chapter: ChapterId): boolean {
  return store.motion === "still" || textChapterAt(store.story.position) === chapter;
}

/** The chapter whose text the visitor has before them: while the chapters are pinned the next one's comes a little before it starts. */
export function chapterOnScreen(): ChapterId {
  return store.motion === "still" ? (chapterIds[store.story.chapter] ?? "low-water") : textChapterAt(store.story.position);
}

export function momentStands(id: MomentId): boolean {
  return store.motion === "still" || (within(moments[id]) && (shownWhile[id]?.() ?? true));
}
