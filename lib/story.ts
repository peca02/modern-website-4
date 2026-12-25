import { chapterCount, chapterIds, chapterIndexAt } from "@/lib/beats";

/** The page's main element, where "Skip to the story" leads (components/Header.tsx). */
export const storyId = "story";

/** The chapter index (components/ChapterIndex.tsx), which a button of the header opens where it is a list. */
export const chapterListId = "chapters";

/**
 * Maps the scroll offset to the story position and back. bounds[i] is the scroll offset where chapter i
 * starts (its top reaches the top of the viewport); the last entry is where the story ends. The scroll
 * driver measures them on every ScrollTrigger refresh and publishes them on <html> as data-story-bounds.
 */
let bounds: readonly number[] = [];

export function setStoryBounds(next: readonly number[]): void {
  bounds = next;
  document.documentElement.dataset.storyBounds = next.map((value) => Math.round(value)).join(",");
}

export function storyAtScroll(y: number): number {
  if (bounds.length !== chapterCount + 1) return 0;
  for (let i = 0; i < chapterCount; i += 1) {
    const start = bounds[i] ?? 0;
    const end = bounds[i + 1] ?? start;
    if (y < end || i === chapterCount - 1) {
      const span = end - start;
      const fraction = span > 0 ? (y - start) / span : 0;
      return Math.min(Math.max(i + fraction, 0), chapterCount);
    }
  }
  return chapterCount;
}

export function scrollAtStory(position: number): number {
  if (bounds.length !== chapterCount + 1) return 0;
  const index = chapterIndexAt(position);
  const start = bounds[index] ?? 0;
  const end = bounds[index + 1] ?? start;
  return start + (end - start) * Math.min(Math.max(position - index, 0), 1);
}

/** Scroll pixels per story unit in the chapter at this position. */
export function storySpanAt(position: number): number {
  const index = chapterIndexAt(position);
  return (bounds[index + 1] ?? 0) - (bounds[index] ?? 0);
}

export function chapterIdAt(position: number): (typeof chapterIds)[number] {
  return chapterIds[chapterIndexAt(position)] ?? chapterIds[0];
}
