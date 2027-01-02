"use client";

import { useRef, type ReactNode } from "react";
import { chapterIds, chapterIndexAt, motionQuery, nightMix, screensBetween, tide, timeOfDay } from "@/lib/beats";
import { gsap, ScrollSmoother, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { applyPageTone } from "@/lib/pageTone";
import { openPage, takeScrollRestoration } from "@/lib/place";
import { store } from "@/lib/store";
import { chapterIdAt, pagePlaceAt, scrollAtPlace, setStoryBounds, storyAtScroll, storySpanAt } from "@/lib/story";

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
 * In ordinary flow the chapters' heights change when the fallback drawings come or go (app/globals.css drawn:), which take
 * a row of their own over some texts: after a lost context, a stalled load or a scene that comes late. The story is then
 * measured anew and the page keeps its place in it, before the browser paints. A window that changes its size is
 * ScrollTrigger's own affair. The browser may itself have moved the scroll by then, to hold what is on screen, and
 * ScrollTrigger have taken that for the visitor's: so the place is the last one in the page as it was measured. Returns what
 * ends the watch.
 */
function keepPlaceInFlow(story: HTMLElement): () => void {
  const measure = () => ({ height: story.offsetHeight, window: `${window.innerWidth} ${window.innerHeight}` });
  let last = measure();
  let y = window.scrollY;
  const scrolled = () => {
    if (story.offsetHeight === last.height) y = window.scrollY;
  };
  const observer = new ResizeObserver(() => {
    const now = measure();
    const moved = now.height !== last.height && now.window === last.window;
    last = now;
    if (moved) {
      const place = pagePlaceAt(y);
      ScrollTrigger.refresh();
      window.scrollTo(0, Math.round(scrollAtPlace(place)));
      ScrollTrigger.update();
    }
    y = window.scrollY;
  });
  observer.observe(story);
  window.addEventListener("scroll", scrolled, { passive: true });
  return () => {
    observer.disconnect();
    window.removeEventListener("scroll", scrolled);
  };
}

/**
 * The smooth-scroll wrapper and the scroll driver. When motion is allowed the chapters' texts are fixed on the screen
 * (components/Chapter.tsx), outside the wrapper, and what scrolls is each chapter's length of scroll, empty, and the
 * footer: a text inside the scrolled content would have to be moved back against it on every frame, and the two moves
 * never cancel to the last thousandth of a pixel, so its rows would jump between two pixels. Without motion the lengths
 * are empty and the page is ordinary flow. It writes the story position, time of day, tide and page tone into the store
 * as the page scrolls.
 */
export function ScrollStage({ children, footer }: Readonly<{ children: ReactNode; footer: ReactNode }>) {
  const story = useRef<HTMLDivElement>(null);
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

        const sections = gsap.utils.toArray<HTMLElement>("[data-chapter]", story.current);
        const lengths = gsap.utils.toArray<HTMLElement>("[data-length]", contentElement);
        // The smoother measures the content once, so the lengths take their heights before it.
        if (full) {
          for (const section of sections) section.dataset.pinned = "";
          lengths.forEach((length, index) => {
            length.style.height = `${100 * screensBetween(index, index + 1)}svh`;
          });
        }

        const smoother = full
          ? ScrollSmoother.create({
              wrapper: wrapperElement,
              content: contentElement,
              smooth: smoothSeconds,
              // Pinned, the content changes its height only with the window, for which ScrollTrigger refreshes; the smoother's
              // own refresh on top of it comes a moment later and lets the page glide again from an earlier place.
              autoResize: false,
              // It would scroll to whatever takes the focus, and a chapter has no place of its own in the page: a control
              // takes the page to where it answers (lib/controlPlace.ts), a chapter is on screen when it gets the focus.
              onFocusIn: (_smoother: ScrollSmoother, event: Event) => !(event.target instanceof Element && event.target.closest("section[data-chapter]")),
            })
          : null;

        // Pinned, a chapter runs from where its top reaches the top of the viewport to where its end does. In flow, a
        // chapter starts where its top reaches the middle of the viewport, so the last one is reachable.
        const triggers = (full ? lengths : sections).map((trigger) =>
          ScrollTrigger.create({ trigger, start: full ? "top top" : "top center", end: full ? "bottom top" : "bottom center" }),
        );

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

        // The smoother refreshes by itself in the first frame after it is made, and a page put somewhere before that would
        // glide there from the start: this frame, asked for after its own, comes after it.
        const firstFrame = new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        });
        void Promise.all([document.fonts.ready, firstFrame]).then(() => {
          ScrollTrigger.refresh();
          openPage();
        });

        const storyElement = story.current;
        const unwatch = full || !storyElement ? undefined : keepPlaceInFlow(storyElement);

        return () => {
          unwatch?.();
          smoother?.kill();
          for (const section of sections) delete section.dataset.pinned;
          for (const length of lengths) length.style.height = "";
        };
      });
      return () => mm.revert();
    },
    { scope: story },
  );

  return (
    <>
      <div ref={story}>{children}</div>
      <div id="smooth-wrapper" ref={wrapper} className="pointer-events-none">
        <div id="smooth-content" ref={content}>
          {chapterIds.map((id) => (
            <div key={id} data-length={id} />
          ))}
          {footer}
        </div>
      </div>
    </>
  );
}
