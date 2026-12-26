import { ChapterIndex } from "@/components/ChapterIndex";
import { chartBox, chartButton } from "@/components/chartBox";
import { FlareMark } from "@/components/FlareMark";
import { Ground } from "@/components/Ground";
import { chapterIds } from "@/lib/beats";
import { header, site } from "@/lib/content";
import { chapterListId, storyId } from "@/lib/story";

/**
 * The fixed header (docs/ART_DIRECTION.md, Site-wide elements), outside the smooth-scroll wrapper and above it: a skip
 * link that shows on focus, the wordmark, a link to the start, and the chapter index, which stands at the right margin
 * where a precise pointer can hover its names, and elsewhere opens from a button. All of them are links the browser
 * follows itself without JavaScript; with it components/Fog.tsx takes them over. Without it the wordmark scrolls away
 * with the page, whose text would pass under it, and the list stands open below it in place of the button, since a link
 * followed in a popover would leave it open over the page.
 */
export function Header() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-margin pt-margin scriptless:absolute plain-list:static plain-list:flex-col plain-list:items-start plain-list:gap-10">
      <a
        href={`#${storyId}`}
        className={`${chartBox} absolute top-margin left-margin z-10 bg-page opacity-0 focus:opacity-100`}
      >
        {header.skip}
      </a>
      <Ground of="wordmark" className="wide:delay-(--transition-duration-beat)">
        <a
          href={`#${chapterIds[0]}`}
          data-header-element=""
          className="type-ui pointer-events-auto -m-2 flex items-center gap-2 p-2 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-current"
        >
          <FlareMark className="h-5 w-auto fill-light" />
          <span>
            {site.name} <span className="sr-only">{header.toStart}</span>
          </span>
        </a>
      </Ground>
      <Ground of="scale" className="margin-scale:hidden scriptless:hidden">
        <button
          type="button"
          popoverTarget={chapterListId}
          data-header-element=""
          className={`${chartButton} pointer-events-auto`}
        >
          {header.chapters}
        </button>
      </Ground>
      <ChapterIndex />
    </header>
  );
}
