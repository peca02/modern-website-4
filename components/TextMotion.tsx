"use client";

import { isChapterId, isMomentId, type ChapterId, type MomentId } from "@/lib/beats";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { store } from "@/lib/store";
import { chapterStands, momentStands } from "@/lib/texts";

type Text = {
  readonly element: HTMLElement;
  readonly chapter: ChapterId;
  /** Every moment round it: a room's log line shows in its own and in its room's. */
  readonly moments: readonly MomentId[];
  shown: boolean | null;
  tween: gsap.core.Tween | null;
};

const chapterOf = (element: HTMLElement): ChapterId | null => {
  const id = element.closest<HTMLElement>("section[data-chapter]")?.dataset.chapter;
  return isChapterId(id) ? id : null;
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
 * enters over the set duration, so two texts never stand together, however fast the page scrolls. The change plays in
 * time and is not bound to the scroll. With reduced motion, when the page opens and after a jump, which happens under the
 * fog, every text takes its state at once. The served HTML holds every text visible, so without JavaScript all stand.
 * Hidden by opacity alone: a text keeps its place, so nothing round it moves, and a screen reader reads all of them in
 * their order at any time; a column whose text is out takes no pointer. It reads the store every frame through
 * gsap.ticker, never React state. Renders nothing.
 */
export function TextMotion() {
  useGSAP(() => {
    const texts = Array.from(document.querySelectorAll<HTMLElement>("[data-text]")).flatMap((element): Text[] => {
      const chapter = chapterOf(element);
      return chapter ? [{ element, chapter, moments: momentsRound(element), shown: null, tween: null }] : [];
    });
    const columns = Array.from(document.querySelectorAll<HTMLElement>("[data-text-column]")).flatMap((element) => {
      const chapter = chapterOf(element);
      return chapter ? [{ element, chapter }] : [];
    });
    const jumped = watchJumps();
    let variant: typeof store.motion | null = null;
    /** The ticker's time at which everything on its way out is gone. */
    let gone = 0;

    const tick = () => {
      const landed = jumped() || variant !== store.motion;
      variant = store.motion;
      const changed = texts.filter((text) => {
        const stands = chapterStands(text.chapter) && text.moments.every(momentStands);
        if (stands === text.shown && !(landed && text.tween)) return false;
        text.shown = stands;
        text.tween?.kill();
        text.tween = null;
        return true;
      });
      if (changed.length === 0) return;
      for (const { element, chapter } of columns) element.toggleAttribute("data-out", !chapterStands(chapter));

      if (landed || variant === "still") {
        for (const { element, shown } of changed) gsap.set(element, { opacity: shown ? 1 : 0 });
        return;
      }
      const { duration, ease } = motion();
      const { time } = gsap.ticker;
      const play = (text: Text, vars: gsap.TweenVars) => {
        text.tween = gsap.to(text.element, {
          ...vars,
          onComplete: () => {
            text.tween = null;
          },
        });
      };
      const showing = ({ element }: Text) => Number(gsap.getProperty(element, "opacity")) > 0;
      for (const text of changed) {
        // One still waiting to enter has nothing to take away.
        if (text.shown || !showing(text)) continue;
        play(text, { opacity: 0, duration: duration.beat, ease: ease.lift });
        gone = time + duration.beat;
      }
      for (const text of changed) {
        // One called back on its way out stands alone in its place, so it need not wait.
        if (text.shown) play(text, { opacity: 1, duration: duration.set, delay: showing(text) ? 0 : Math.max(gone - time, 0), ease: ease.set });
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
