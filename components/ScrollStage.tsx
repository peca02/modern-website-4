"use client";

import { useRef, type ReactNode } from "react";
import { chapterIndexAt, chapterLength, isChapterId, motionQuery, nightMix, tide, timeOfDay } from "@/lib/beats";
import { gsap, ScrollSmoother, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { applyPageTone } from "@/lib/pageTone";
import { openPage, takeScrollRestoration } from "@/lib/place";
import { store } from "@/lib/store";
import { chapterIdAt, setStoryBounds, storyAtScroll, storySpanAt } from "@/lib/story";

const smoothSeconds = 1.2;

function writeStory(y: number, velocity: number, publish: { story: string; chapter: string }): void {
  const html = document.documentElement;
  const position = storyAtScroll(y);
  const chapter = chapterIndexAt(position);
  store.scroll.y = y;
  store.scroll.velocity = velocity;
  store.story.position = position;
  store.story.chapter = chapter;
  store.story.fraction = position - chapter;
  store.story.velocity = velocity / Math.max(storySpanAt(position), 1);
  store.timeOfDay = timeOfDay(position);
  store.tide = tide(position);
  applyPageTone(nightMix(store.timeOfDay));

  const story = position.toFixed(4);
  if (story !== publish.story) {
    html.dataset.story = story;
    publish.story = story;
  }
  const id = chapterIdAt(position);
  if (id !== publish.chapter) {
    html.dataset.chapter = id;
    publish.chapter = id;
  }
}

/**
 * The smooth-scroll wrapper and the scroll driver: pins the chapters when motion is allowed and writes
 * the story position, time of day, tide and page tone into the store as the page scrolls.
 */
export function ScrollStage({ children }: Readonly<{ children: ReactNode }>) {
  const wrapper = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      takeScrollRestoration();
      const mm = gsap.matchMedia();
      mm.add({ full: motionQuery, still: `not all and ${motionQuery}` }, (context) => {
        const full = context.conditions?.full === true;
        const html = document.documentElement;
        const wrapperElement = wrapper.current;
        const contentElement = content.current;
        if (!wrapperElement || !contentElement) return;

        store.motion = full ? "full" : "still";
        html.dataset.motion = store.motion;

        const smoother = full
          ? ScrollSmoother.create({
              wrapper: wrapperElement,
              content: contentElement,
              smooth: smoothSeconds,
              // Pinned, the content changes its height only with the window, for which ScrollTrigger refreshes; the smoother's
              // own refresh on top of it comes a moment later and lets the page glide again from an earlier place.
              autoResize: false,
              // It would scroll to whatever takes the focus, which in a pinned chapter lands beside the place: a control
              // takes the page to where it answers (lib/controlPlace.ts), a chapter is on screen when it gets the focus.
              onFocusIn: (_smoother: ScrollSmoother, event: Event) => !(event.target instanceof Element && event.target.closest("section[data-chapter]")),
            })
          : null;

        // Pinned, a chapter spans its length in screen heights from where its top reaches the top of the
        // viewport: the pin holds it for all but the last screen height, in which it scrolls away. In flow,
        // a chapter starts where its top reaches the middle of the viewport, so the last one is reachable.
        const sections = gsap.utils.toArray<HTMLElement>("[data-chapter]", contentElement);
        const triggers = sections.map((section) => {
          const id = section.dataset.chapter;
          const length = isChapterId(id) ? chapterLength[id] : 1;
          if (full) section.dataset.pinned = "";
          return ScrollTrigger.create({
            trigger: section,
            start: full ? "top top" : "top center",
            end: () => (full ? `+=${(length - 1) * window.innerHeight}` : "bottom center"),
            pin: full,
            invalidateOnRefresh: true,
          });
        });

        const publish = { story: "", chapter: "" };
        ScrollTrigger.create({
          start: 0,
          end: "max",
          onRefresh: (self) => {
            const max = ScrollTrigger.maxScroll(window);
            const starts = triggers.map((trigger, index) => (index === 0 ? 0 : trigger.start));
            const last = triggers[triggers.length - 1];
            // The story ends with the last chapter, not with the page: what follows it scrolls by over its last frame.
            const end = last ? Math.min(last.end + (full ? window.innerHeight : 0), max) : max;
            const bounds = [...starts, end].map((value, index, all) =>
              index === 0 ? value : Math.max(value, (all[index - 1] ?? 0) + 1),
            );
            setStoryBounds(bounds);
            writeStory(self.scroll(), 0, publish);
          },
          onUpdate: (self) => writeStory(self.scroll(), self.getVelocity(), publish),
        });

        // The browser scrolls the wrapper itself to an element that takes the focus outside it; the page moves instead
        // (lib/controlPlace.ts), so the wrapper is put back before that shows.
        const holdWrapper = () => {
          if (smoother && wrapperElement.scrollTop !== 0) wrapperElement.scrollTop = 0;
        };
        wrapperElement.addEventListener("scroll", holdWrapper);

        // The smoother refreshes by itself in the first frame after it is made, and a page put somewhere before that would
        // glide there from the start: this frame, asked for after its own, comes after it.
        const firstFrame = new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        });
        void Promise.all([document.fonts.ready, firstFrame]).then(() => {
          ScrollTrigger.refresh();
          openPage();
        });

        return () => {
          wrapperElement.removeEventListener("scroll", holdWrapper);
          smoother?.kill();
          for (const section of sections) delete section.dataset.pinned;
        };
      });
      return () => mm.revert();
    },
    { scope: wrapper },
  );

  return (
    <div id="smooth-wrapper" ref={wrapper}>
      <div id="smooth-content" ref={content}>
        {children}
      </div>
    </div>
  );
}

