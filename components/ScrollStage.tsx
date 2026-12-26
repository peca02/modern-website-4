"use client";

import { useRef, type ReactNode } from "react";
import { chapterCount, chapterIndexAt, motionQuery, nightMix, screensBetween, tide, timeOfDay } from "@/lib/beats";
import { gsap, ScrollSmoother, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { applyPageTone } from "@/lib/pageTone";
import { openPage, takeScrollRestoration } from "@/lib/place";
import { store } from "@/lib/store";
import { chapterIdAt, setStoryBounds, storyAtScroll, storySpanAt } from "@/lib/story";

const smoothSeconds = 1.2;

/**
 * Screen heights for which a chapter's stage is pinned before the chapter and after it, as far as the story reaches: its
 * text comes and goes in time, so the page must be able to scroll on meanwhile without carrying it off.
 */
const stageRoom = 2;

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
 * The smooth-scroll wrapper and the scroll driver: when motion is allowed it gives each chapter its length of scroll and
 * pins its text's stage in place (components/Chapter.tsx), and it writes the story position, time of day, tide and page
 * tone into the store as the page scrolls.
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

        const sections = gsap.utils.toArray<HTMLElement>("[data-chapter]", contentElement);
        const stages = full
          ? sections.flatMap((section, index) => {
              const element = section.querySelector<HTMLElement>("[data-stage]");
              const before = Math.min(screensBetween(0, index), stageRoom);
              const after = Math.min(screensBetween(index + 1, chapterCount), stageRoom);
              return element ? [{ section, element, length: screensBetween(index, index + 1), before, after }] : [];
            })
          : [];
        // Pinned, a chapter's section is as tall as its scroll and holds nothing but its stage, which starts `before` it;
        // the smoother measures the content once, so they take their places first.
        for (const { section, element, length, before } of stages) {
          section.dataset.pinned = "";
          section.style.height = `${100 * length}svh`;
          element.style.top = `${-100 * before}svh`;
        }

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

        // Pinned, a chapter runs from where its top reaches the top of the viewport to where its end does. In flow, a
        // chapter starts where its top reaches the middle of the viewport, so the last one is reachable.
        const triggers = sections.map((section) =>
          ScrollTrigger.create({ trigger: section, start: full ? "top top" : "top center", end: full ? "bottom top" : "bottom center" }),
        );
        for (const { section, element, before, after } of stages) {
          // Let go, a stage scrolls with the page, so it shows nothing, even if the page flew by faster than its text left.
          const loosen = ({ progress }: ScrollTrigger) => {
            element.toggleAttribute("data-loose", (progress === 0 && before > 0) || (progress === 1 && after > 0));
          };
          ScrollTrigger.create({
            trigger: element,
            pin: element,
            pinSpacing: false,
            start: "top top",
            end: () => `+=${section.offsetHeight + (before + after) * element.offsetHeight}`,
            invalidateOnRefresh: true,
            onToggle: loosen,
            onRefresh: loosen,
          });
        }

        const publish = { story: "", chapter: "" };
        ScrollTrigger.create({
          start: 0,
          end: "max",
          onRefresh: (self) => {
            const max = ScrollTrigger.maxScroll(window);
            const starts = triggers.map((trigger, index) => (index === 0 ? 0 : trigger.start));
            const last = triggers[triggers.length - 1];
            // The story ends with the last chapter, not with the page: what follows it scrolls by over its last frame.
            const end = last ? Math.min(last.end, max) : max;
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
          for (const { section, element } of stages) {
            delete section.dataset.pinned;
            section.style.height = "";
            element.style.top = "";
            element.removeAttribute("data-loose");
          }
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

