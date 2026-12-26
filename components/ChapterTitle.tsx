import type { ChapterId } from "@/lib/beats";
import { chapterTitles } from "@/lib/content";

/** A chapter's h2, which names its section (components/Chapter.tsx). */
export function ChapterTitle({ id }: Readonly<{ id: ChapterId }>) {
  return (
    <h2 id={`${id}-title`} data-text="" className="type-display">
      {chapterTitles[id]}
    </h2>
  );
}
