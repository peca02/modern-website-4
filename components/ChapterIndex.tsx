"use client";

import { useRef } from "react";
import { chartButton } from "@/components/chartBox";
import { chapterIds, chapterLength } from "@/lib/beats";
import { chapterTitles, header } from "@/lib/content";
import { gsap, useGSAP } from "@/lib/gsap";
import { takesLamp } from "@/lib/ground";
import { store } from "@/lib/store";
import { chapterListId } from "@/lib/story";
import { clamp01 } from "@/lib/track";

/**
 * The chapter index (docs/ART_DIRECTION.md, Site-wide elements), drawn as the graduated scale of a chart's border: a
 * ladder with a mark where each chapter starts, every part as long as its chapter over a common minimum, filled as far as
 * the story has come, the chapters' numbers at the marks. Where a precise pointer has room (margin-scale:) it stands at
 * the right margin and a chapter's name shows on hover and focus; elsewhere it is a native popover over the whole screen
 * with the names beside the numbers, opened from the header, and without JavaScript (plain-list:) it stands open in the page;
 * the scale then stays on the page's first screen. The links are the chapters'
 * own; components/Fog.tsx takes them over. It reads the story on gsap.ticker, never React state.
 */
export function ChapterIndex() {
  const root = useRef<HTMLElement>(null);

  useGSAP(() => {
    const element = root.current;
    if (!element) return;
    const links = Array.from(element.querySelectorAll<HTMLAnchorElement>("a"));
    const fills = Array.from(element.querySelectorAll<HTMLElement>("[data-fill]"));
    const shown = { position: -1, chapter: -1 };

    const tick = () => {
      const { position, chapter } = store.story;
      const dark = takesLamp("scale");
      if (dark !== element.hasAttribute("data-dark")) element.toggleAttribute("data-dark", dark);
      if (position !== shown.position) {
        fills.forEach((fill, index) => {
          const before = clamp01(shown.position - index);
          const share = clamp01(position - index);
          if (share !== before || shown.position < 0) fill.style.transform = `scaleY(${share.toFixed(4)})`;
        });
        shown.position = position;
      }
      if (chapter !== shown.chapter) {
        links.forEach((link, index) => {
          link.toggleAttribute("data-current", index === chapter);
          if (index === chapter) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
        shown.chapter = chapter;
      }
    };

    gsap.ticker.add(tick);
    tick();
    return () => gsap.ticker.remove(tick);
  });

  return (
    <nav
      ref={root}
      id={chapterListId}
      popover="auto"
      aria-label={header.chapters}
      className="pointer-events-auto fixed inset-0 hidden size-full flex-col gap-8 overflow-y-auto bg-page p-margin text-chart-ink open:flex night:text-lamp scriptless:absolute plain-list:static plain-list:flex plain-list:h-auto plain-list:overflow-visible plain-list:p-0 margin-scale:right-margin margin-scale:left-auto margin-scale:my-auto margin-scale:flex margin-scale:h-3/5 margin-scale:w-auto margin-scale:overflow-visible margin-scale:bg-transparent margin-scale:p-0 margin-scale:transition-colors margin-scale:duration-beat margin-scale:scene-live:text-chart-ink margin-scale:scene-live:data-dark:text-lamp"
    >
      <button
        type="button"
        popoverTarget={chapterListId}
        popoverTargetAction="hide"
        className={`${chartButton} self-end margin-scale:hidden plain-list:hidden`}
      >
        {header.close}
      </button>
      <ol data-header-element="" className="flex grow flex-col plain-list:h-160">
        {chapterIds.map((id, index) => (
          <li key={id} className="group/part shrink-0 basis-6" style={{ flexGrow: chapterLength[id] }}>
            <a href={`#${id}`} className="group relative flex h-full gap-4 outline-none margin-scale:flex-row-reverse margin-scale:gap-2">
              <span className="relative w-2 shrink-0 border-x border-t border-current group-last/part:border-b">
                <span data-fill="" className="absolute inset-0 origin-top bg-current" style={{ transform: "scaleY(0)" }} />
              </span>
              <span className="type-ui flex h-0 w-6 items-center justify-end group-data-current:font-bold">
                <span className="translate-y-0.5 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-current">{index + 1}</span>
              </span>
              <span className="type-title flex h-0 items-center gap-2 whitespace-nowrap margin-scale:type-ui margin-scale:pointer-events-none margin-scale:absolute margin-scale:top-0 margin-scale:right-full margin-scale:mr-1 margin-scale:opacity-0 margin-scale:transition-opacity margin-scale:duration-beat margin-scale:group-hover:opacity-100 margin-scale:group-focus-visible:opacity-100">
                <span className="translate-y-0.5">{chapterTitles[id]}</span>
                <span className="hidden h-px w-4 bg-current margin-scale:block" />
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
