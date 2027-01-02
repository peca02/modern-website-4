import { placementClass } from "@/components/Chapter";
import { FlareMark } from "@/components/FlareMark";
import { chapterIds } from "@/lib/beats";
import { site } from "@/lib/content";
import { chapterGround } from "@/lib/pageTone";

/**
 * The footer (docs/ART_DIRECTION.md, Site-wide elements): a screen below the last chapter, in normal flow over the last
 * frame, which holds behind it, since the story ends with the chapter and not with the page (components/ScrollStage.tsx).
 * Its text stands where the last chapter's title stood, low under the tower, and like it is a text column the light
 * label gives way to. Nothing in it takes the focus: a link here would need a way to come from far away without running
 * the story past the visitor (lib/jump.ts comeTo). Without JavaScript it stands on the last chapter's ground.
 */
const { colour, night } = chapterGround(chapterIds[chapterIds.length - 1]);

export function Footer() {
  return (
    <footer className={`grid-page min-h-svh py-20 unscripted:own-ground ${night ? "unscripted:text-lamp" : ""}`} style={{ "--ground": colour }}>
      <div data-text-column="" className={`pointer-events-auto flex flex-col gap-6 scene-live:text-lamp ${placementClass.closing}`}>
        <p className="type-title flex items-center gap-2">
          <FlareMark className="h-7 w-auto fill-light" />
          {site.name}
        </p>
        <p className="type-body max-w-measure">{site.storyLine}</p>
        <p className="type-ui">{site.credit}</p>
      </div>
    </footer>
  );
}
