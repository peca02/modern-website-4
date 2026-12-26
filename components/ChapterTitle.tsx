import type { ChapterId } from "@/lib/beats";
import { chapterTitles } from "@/lib/content";
import { titleEntrance, titleExit } from "@/lib/entrances";

/** A chapter's h2, which names its section (components/Chapter.tsx). */
export function ChapterTitle({ id }: Readonly<{ id: ChapterId }>) {
  return (
    <h2 id={`${id}-title`} data-text={titleEntrance(id)} data-text-leaves={titleExit(id)} className="type-display">
      {chapterTitles[id]}
    </h2>
  );
}
