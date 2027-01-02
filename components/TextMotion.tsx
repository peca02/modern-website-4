"use client";

import { isChapterId, isMomentId, type ChapterId, type MomentId } from "@/lib/beats";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { store } from "@/lib/store";
import { chapterStands, drawingStands, momentStands } from "@/lib/texts";

/** The climb's lines: their size far away and as they pass the camera, and the seconds they take to leave. */
const depth = { far: 0.72, near: 1.5, passes: 0.36 };

type Text = {
  readonly element: HTMLElement;
  /** Whether the story wants it on screen now. */
  readonly stands: () => boolean;
  /** The chapter's fallback drawing. */
  readonly drawing: boolean;
  /** It comes from the depth and passes the camera, instead of fading in its place. */
  readonly deep: boolean;
  /** The preloader brings it to its place, where it then stands at once. */
  readonly carried: boolean;
  shown: boolean | null;
  tween: gsap.core.Tween | null;
};

const chapterOf = (element: HTMLElement): ChapterId | null => {
  const id = element.closest<HTMLElement>("section[data-chapter]")?.dataset.chapter;
  return isChapterId(id) ? id : null;
};

/** A text is hidden by opacity alone, so a screen reader still reads it; a drawing, which is not read, leaves the page (data-away), so its many parts cost a scrolled frame nothing. */
const putAway = ({ element, drawing }: Text, away: boolean) => {
  if (drawing) element.toggleAttribute("data-away", away);
};

function momentsRound(element: HTMLElement): MomentId[] {
  const found: MomentId[] = [];
  for (let at = element.closest<HTMLElement>("[data-moment]"); at; at = at.parentElement?.closest<HTMLElement>("[data-moment]") ?? null) {
    const id = at.dataset.moment;
    if (id !== undefined && isMomentId(id)) found.push(id);
  }
  return found;
}

/**
 * Plays the coming and going of every text (data-text: a title, a line, the readings, a control as a whole) in its place
 * on the screen (docs/ART_DIRECTION.md, Layout and framing): a text stands while its chapter's does and its moment lasts
 * (lib/texts.ts). Where the story passes a change, what leaves goes over a beat, all at once, and only then what comes
 * enters over the set duration, so two texts never stand together, however fast the page scrolls. Texts fade, quietly, so
 * the scene keeps the eye; only the climb's log lines (data-text="depth"), while the camera is inside the tower, come from
 * deep in the frame and leave past the camera, and the other way round as the page scrolls back. The change plays in time
 * and is not bound to the scroll. With reduced motion, when the page opens in the middle of the story and after a jump, which
 * happens under the fog, every text takes its state at once; at the story's start the hero waits for the preloader to call
 * it in (store.opening.texts), and its title takes the place of the name the preloader has brought there. The served HTML holds every text visible, so without JavaScript all stand.
 * Hidden by opacity alone: a text keeps its place, so nothing round it moves, and a screen reader reads all of them in
 * their order at any time; a column whose text is out takes no pointer. A chapter's fallback drawing
 * (components/drawing/ChapterDrawing.tsx) comes and goes with its text. It reads the store every frame through
 * gsap.ticker, never React state. Renders nothing.
 */
export function TextMotion() {
  useGSAP(() => {
    const texts = Array.from(document.querySelectorAll<HTMLElement>("[data-text], [data-drawing]")).flatMap((element): Text[] => {
      const chapter = chapterOf(element);
      if (!chapter) return [];
      const drawing = element.dataset.drawing !== undefined;
      // Every moment round it: a room's log line shows in its own and in its room's.
      const moments = momentsRound(element);
      const stands = drawing ? () => drawingStands(chapter) : () => chapterStands(chapter) && moments.every(momentStands);
      return [{ element, stands, drawing, deep: element.dataset.text === "depth", carried: element.dataset.text === "carried", shown: null, tween: null }];
    });
    const columns = Array.from(document.querySelectorAll<HTMLElement>("[data-text-column]")).flatMap((element) => {
      const chapter = chapterOf(element);
      return chapter ? [{ element, chapter }] : [];
    });
    const jumped = watchJumps();
    let variant: typeof store.motion | null = null;
    /** The ticker's time at which everything on its way out is gone. */
    let gone = 0;
    let position = store.story.position;
    let forward = true;
    let called = false;

    const tick = () => {
      // Called in under a cover that then lifts off the whole page, not as the scene opens.
      const uncovered = store.opening.texts && !called && store.opening.cleared === 1;
      called = store.opening.texts;
      const landed = jumped() || uncovered || variant !== store.motion;
      variant = store.motion;
      if (store.story.position !== position) forward = store.story.position > position;
      position = store.story.position;
      const changed = texts.filter((text) => {
        const stands = store.opening.texts && text.stands();
        if (stands === text.shown && !(landed && text.tween)) return false;
        text.shown = stands;
        text.tween?.kill();
        text.tween = null;
        return true;
      });
      if (changed.length === 0) return;
      for (const { element, chapter } of columns) element.toggleAttribute("data-out", !chapterStands(chapter));

      if (landed || variant === "still") {
        for (const text of changed) {
          putAway(text, !text.shown);
          gsap.set(text.element, { opacity: text.shown ? 1 : 0, clearProps: "transform" });
        }
        return;
      }
      const { duration, ease } = motion();
      const { time } = gsap.ticker;
      const play = (text: Text, from: gsap.TweenVars, to: gsap.TweenVars) => {
        text.tween = gsap.fromTo(text.element, from, {
          ...to,
          immediateRender: false,
          clearProps: "transform",
          onComplete: () => {
            text.tween = null;
            putAway(text, !text.shown);
          },
        });
      };
      const showing = ({ element }: Text) => Number(gsap.getProperty(element, "opacity")) > 0;
      for (const text of changed) {
        if (text.shown) continue;
        // One still waiting to enter has nothing to take away.
        if (!showing(text)) {
          putAway(text, true);
          continue;
        }
        const seconds = text.deep ? depth.passes : duration.beat;
        play(text, {}, { opacity: 0, ...(text.deep && { scale: forward ? depth.near : depth.far }), duration: seconds, ease: ease.lift });
        gone = Math.max(gone, time + seconds);
      }
      for (const text of changed) {
        if (!text.shown) continue;
        if (text.carried && store.opening.cleared < 1) {
          gsap.set(text.element, { opacity: 1 });
          continue;
        }
        // One called back on its way out stands alone in its place, so it need not wait, and comes back from where it is.
        const back = showing(text);
        putAway(text, false);
        const from = text.deep && !back ? { scale: forward ? depth.far : depth.near } : {};
        play(text, from, { opacity: 1, ...(text.deep && { scale: 1 }), duration: duration.set, delay: back ? 0 : Math.max(gone - time, 0), ease: ease.set });
      }
    };

    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      for (const { tween } of texts) tween?.kill();
    };
  });

  return null;
}
