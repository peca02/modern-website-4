"use client";

import { useRef } from "react";
import { isChapterId } from "@/lib/beats";
import { gsap, useGSAP } from "@/lib/gsap";
import { jumpToChapter } from "@/lib/jump";
import { pageColour } from "@/lib/pageTone";
import { rgbToCss } from "@/lib/palette";
import { store } from "@/lib/store";
import { storyId } from "@/lib/story";
import { chapterOnScreen } from "@/lib/texts";

/** A plain click, which stays on this page; with a modifier the browser opens the link itself. */
function isPlain(event: MouseEvent): boolean {
  return event.button === 0 && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/** The phones' list the link stands in, when it is open over the page. */
function openList(link: HTMLElement): HTMLElement | null {
  const list = link.closest<HTMLElement>("[popover]");
  return list?.matches(":popover-open") ? list : null;
}

/**
 * The fog of a jump (docs/ART_DIRECTION.md, Site-wide elements), over the scene and the text and under the header, and
 * the links that raise it: every link to a chapter on the page is taken over here and jumps there (lib/jump.ts) instead
 * of scrolling through the story; "Skip to the story" gives the focus to the chapter on screen without moving the page.
 * Without JavaScript they are plain links. It reads store.jump on gsap.ticker, never React state.
 */
export function Fog() {
  const layer = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const element = layer.current;
    if (!element) return;
    let shown = 0;

    const tick = () => {
      const { fog, tone } = store.jump;
      if (fog === 0 && shown === 0) return;
      shown = fog;
      element.style.opacity = String(fog);
      element.style.backgroundColor = rgbToCss(pageColour(tone));
    };

    const onClick = (event: MouseEvent) => {
      if (!isPlain(event) || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
      const id = link?.hash.slice(1);
      if (!link || !id) return;
      if (id === storyId) {
        event.preventDefault();
        document.getElementById(chapterOnScreen())?.focus({ preventScroll: true });
        return;
      }
      if (!isChapterId(id)) return;
      event.preventDefault();
      const list = openList(link);
      // The list covers the page in the page colour, as the closed fog does, so it gives way to it at once.
      jumpToChapter(id, list !== null);
      list?.hidePopover();
    };

    gsap.ticker.add(tick);
    document.addEventListener("click", onClick);
    return () => {
      gsap.ticker.remove(tick);
      document.removeEventListener("click", onClick);
    };
  });

  return <div ref={layer} aria-hidden="true" data-fog="" className="pointer-events-none fixed inset-0 z-10 opacity-0" />;
}
