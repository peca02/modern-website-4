"use client";

import { isChapterId, isMomentId, type ChapterId, type MomentId } from "@/lib/beats";
import { isEntrance } from "@/lib/entrances";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { store } from "@/lib/store";
import { createTextMove, type TextMove } from "@/lib/textMoves";
import { chapterStands, momentStands } from "@/lib/texts";

/** Seconds between two texts that enter together, in the page's order. */
const between = 0.14;

type Text = {
  readonly chapter: ChapterId;
  /** Every moment round it: a room's log line shows in its own and in its room's. */
  readonly moments: readonly MomentId[];
  shown: boolean | null;
  readonly move: TextMove;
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
 * on the screen (docs/ART_DIRECTION.md, Layout and framing and Motion language): a text stands while its chapter's does and
 * its moment lasts (lib/texts.ts). Where the story passes a change, what leaves goes all at once, and only then what comes
 * enters, one text after another in the page's order, so two texts never stand together, however fast the page scrolls.
 * How each comes and goes is its data-text's value (lib/entrances.ts), and data-text-leaves' where it goes on another way
 * (lib/textMoves.ts). The change plays in time and is not bound to the scroll. With reduced motion, when the page opens,
 * after a jump, which happens under the fog, and when the window's width changes, every text takes its state at once.
 * The served HTML holds every text visible, so without JavaScript all stand. A text that is out is hidden by opacity
 * alone: it keeps its place, so nothing round it moves, and a screen reader reads all of them in their order at any time;
 * a column whose text is out takes no pointer. <html data-texts> says whether any text is on its way (moving) or all
 * stand as they should (settled). It reads the store every frame through gsap.ticker, never React state. Renders nothing.
 */
export function TextMotion() {
  useGSAP(() => {
    const page = document.documentElement;
    const texts: Text[] = [];
    const publish = () => {
      page.dataset.texts = texts.some(({ move }) => move.moving()) ? "moving" : "settled";
    };
    for (const element of document.querySelectorAll<HTMLElement>("[data-text]")) {
      const chapter = chapterOf(element);
      const { text: comes, textLeaves: leaves = comes } = element.dataset;
      if (!chapter || !isEntrance(comes) || !isEntrance(leaves)) throw new Error(`a text without its chapter or its entrance: ${element.textContent}`);
      texts.push({ chapter, moments: momentsRound(element), shown: null, move: createTextMove(element, comes, leaves, publish) });
    }
    const columns = Array.from(document.querySelectorAll<HTMLElement>("[data-text-column]")).flatMap((element) => {
      const chapter = chapterOf(element);
      return chapter ? [{ element, chapter }] : [];
    });
    const jumped = watchJumps();
    let variant: typeof store.motion | null = null;
    let width = store.viewport.width;
    /** The way the story runs: a text that passes the camera comes back from it when the page scrolls back. */
    let position = store.story.position;
    let forward = true;
    /** The ticker's time at which everything on its way out is gone. */
    let gone = 0;

    const tick = () => {
      const landed = jumped() || variant !== store.motion || width !== store.viewport.width;
      variant = store.motion;
      width = store.viewport.width;
      if (store.story.position !== position) forward = store.story.position > position;
      position = store.story.position;
      const changed = texts.filter((text) => {
        const stands = chapterStands(text.chapter) && text.moments.every(momentStands);
        if (stands === text.shown && !(landed && text.move.moving())) return false;
        text.shown = stands;
        return true;
      });
      if (changed.length === 0) return;
      for (const { element, chapter } of columns) element.toggleAttribute("data-out", !chapterStands(chapter));

      if (landed || variant === "still") {
        for (const { move, shown } of changed) move.place(shown === true);
        publish();
        return;
      }
      const { time } = gsap.ticker;
      for (const { move, shown } of changed) {
        if (shown) continue;
        if (move.showing()) gone = time + motion().duration.exit;
        move.leave(forward);
      }
      // One called back on its way out stands alone in its place, so it need not wait.
      changed
        .filter(({ shown }) => shown)
        .forEach(({ move }, index) => move.enter(Math.max(gone - time, 0) + index * between, forward));
      publish();
    };

    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      for (const { move } of texts) move.place(true);
      delete page.dataset.texts;
    };
  });

  return null;
}
