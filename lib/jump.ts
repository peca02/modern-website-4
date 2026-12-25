import { chapterIds, isChapterId, type ChapterId } from "@/lib/beats";
import { gsap, motion, ScrollSmoother, ScrollTrigger } from "@/lib/gsap";
import { loadSnapshot } from "@/lib/loadClock";
import { store } from "@/lib/store";
import { scrollAtStory } from "@/lib/story";

/**
 * Takes the page to another place of the story without running the story between (docs/ART_DIRECTION.md, Site-wide
 * elements): the fog closes over the scene and the text (store.jump.fog, drawn by components/Fog.tsx), the page is put
 * there, and the fog lifts once the scene has drawn the new place. With reduced motion the page jumps at once. Client
 * only.
 */

/** Seconds the fog takes to close; it lifts over the set duration, most of it in the first half, about a second in all. */
const closeSeconds = 0.3;

/** Nearer than this, in screen heights, the page scrolls to a control instead of closing the fog. */
const nearScreens = 1;

let travel: gsap.core.Timeline | null = null;
let waiting: (() => void) | null = null;

const resets = new Map<ChapterId, () => void>();

/**
 * A chapter's control gives here what makes it forget the visitor: a chapter begins anew when the page jumps into it, as
 * it does when the story scrolls back above it. Returns what takes it back.
 */
export function onJumpInto(chapter: ChapterId, reset: () => void): () => void {
  resets.set(chapter, reset);
  return () => {
    resets.delete(chapter);
  };
}

/** Puts the page at a scroll offset, resets the chapter's control and counts the jump in one go, so nothing sees one without the others. */
function land(chapter: ChapterId, top: number): void {
  // Rounded up: a pixel short, the story would still stand at the end of the chapter before.
  const y = Math.ceil(top);
  const smoother = ScrollSmoother.get();
  if (smoother) {
    // It updates the story itself: asking ScrollTrigger for another update in the same tick would put the page back where
    // it was. A set that moves nothing it takes as still to come, and swallows the visitor's next scroll.
    if (smoother.scrollTop() !== y || window.scrollY !== y) smoother.scrollTop(y);
  } else {
    window.scrollTo({ top: y, behavior: "instant" });
    ScrollTrigger.update();
  }
  resets.get(chapter)?.();
  store.jump.count += 1;
}

/** Whether the scene has drawn the place the last jump landed in; without a live scene there is nothing to wait for. */
function drawn(): boolean {
  return loadSnapshot().scene !== "ready" || store.jump.drawn === store.jump.count;
}

function stopWaiting(): void {
  if (waiting) gsap.ticker.remove(waiting);
  waiting = null;
}

/**
 * Jumps to a scroll offset in a chapter (read on arrival, as the page may change size meanwhile). A jump while another
 * is under way takes over from the fog as it stands. `covered`: the page is hidden already, by the phones' list.
 */
function jump(chapter: ChapterId, top: () => number, arrived: () => void, covered: boolean): void {
  travel?.kill();
  stopWaiting();
  const arrive = () => {
    land(chapter, top());
    arrived();
  };
  if (store.motion === "still") {
    store.jump.fog = 0;
    travel = gsap.timeline().call(arrive, undefined, 0);
    return;
  }
  const { jump: state } = store;
  if (state.fog === 0) state.tone = store.page.mix;
  if (covered) state.fog = 1;
  const { ease, duration } = motion();
  const timeline = gsap.timeline();
  timeline
    .to(state, { fog: 1, duration: closeSeconds * (1 - state.fog), ease: ease.set })
    .call(arrive)
    .addPause(">", () => {
      stopWaiting();
      waiting = () => {
        if (!drawn()) return;
        stopWaiting();
        timeline.play();
      };
      gsap.ticker.add(waiting);
    })
    .to(state, { tone: () => store.page.mix, duration: duration.beat, ease: ease.flat })
    .to(state, { fog: 0, duration: duration.set, ease: ease.set }, "<50%");
  travel = timeline;
}

/** Jumps to a chapter's start and gives it the focus, so Tab and a screen reader go on from there. */
export function jumpToChapter(id: ChapterId, covered = false): void {
  const section = document.getElementById(id);
  if (!section) return;
  jump(
    id,
    () => (store.motion === "still" ? section.getBoundingClientRect().top + window.scrollY : scrollAtStory(chapterIds.indexOf(id))),
    () => section.focus({ preventScroll: true }),
    covered,
  );
}

let opened = false;

/**
 * A page opened at a chapter's link (in a new tab, or from elsewhere) starts there once the pins are set; the browser went
 * by the page's height before them. Not after a reload, where the browser puts the page back where it was.
 */
export function openAtLink(): void {
  if (opened) return;
  opened = true;
  const id = window.location.hash.slice(1);
  const [entry] = performance.getEntriesByType("navigation");
  const fresh = entry instanceof PerformanceNavigationTiming && entry.type === "navigate";
  if (fresh && store.motion === "full" && isChapterId(id)) land(id, scrollAtStory(chapterIds.indexOf(id)));
}

/** Takes the page to the story position where a control answers: it scrolls there from near by, and jumps from far away. */
export function comeTo(chapter: ChapterId, position: number): void {
  const top = scrollAtStory(position);
  const smoother = ScrollSmoother.get();
  if (smoother && store.motion === "full" && store.jump.fog === 0 && Math.abs(top - store.scroll.y) <= nearScreens * window.innerHeight) {
    smoother.scrollTo(Math.ceil(top), true);
    return;
  }
  jump(chapter, () => scrollAtStory(position), () => undefined, false);
}

/** Tells, each time it is asked, whether the page has jumped since the last time: what would take time then happens at once. */
export function watchJumps(): () => boolean {
  let seen = store.jump.count;
  return () => {
    const jumped = store.jump.count !== seen;
    seen = store.jump.count;
    return jumped;
  };
}
