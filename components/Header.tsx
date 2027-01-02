import { ChapterIndex } from "@/components/ChapterIndex";
import { chartBox, chartButton } from "@/components/chartBox";
import { Ground } from "@/components/Ground";
import { HeaderFlare } from "@/components/HeaderFlare";
import { SoundButton } from "@/components/SoundButton";
import { chapterIds } from "@/lib/beats";
import { header, site } from "@/lib/content";
import { chapterListId, storyId } from "@/lib/story";

/**
 * The fixed header (docs/ART_DIRECTION.md, Site-wide elements), outside the smooth-scroll wrapper and above it: a skip
 * link that shows on focus, the wordmark, a link to the start, the sound button, and the chapter index, which stands at the right margin
 * where a precise pointer can hover its names, and elsewhere opens from a button. All of them are links the browser
 * follows itself without JavaScript; with it components/Fog.tsx takes them over. Without it the wordmark scrolls away
 * with the page, whose text would pass under it, the scale with it, since it could not follow the page into the night, and the list stands open below it in place of the button, since a link
 * followed in a popover would leave it open over the page.
 */
export function Header() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 held:has-focus-visible:z-40 flex items-center justify-between px-margin pt-margin scriptless:absolute scriptless:h-svh scriptless:items-start plain-list:static plain-list:h-auto plain-list:flex-col plain-list:items-start plain-list:gap-10">
      <a
        href={`#${storyId}`}
        className={`${chartBox} absolute top-margin left-margin z-10 bg-page opacity-0 focus:opacity-100`}
      >
        {header.skip}
      </a>
      <Ground of="wordmark">
        <a
          href={`#${chapterIds[0]}`}
          data-header-element=""
          className="type-ui pointer-events-auto -m-2 flex items-center gap-2 p-2 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-current"
        >
          <HeaderFlare />
          <span>
            {site.name} <span className="sr-only">{header.toStart}</span>
          </span>
        </a>
      </Ground>
      <Ground of="scale" className="flex gap-2 scriptless:hidden">
        <SoundButton />
        <button
          type="button"
          popoverTarget={chapterListId}
          data-header-element=""
          className={`${chartButton} pointer-events-auto margin-scale:hidden`}
        >
          {header.chapters}
        </button>
      </Ground>
      <ChapterIndex />
    </header>
  );
}
