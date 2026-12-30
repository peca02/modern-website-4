import { gsap } from "@/lib/gsap";

/**
 * The browser draws the page with small programs of its own, each made when something is first drawn in a new way: a text
 * that fades, one that changes its size, a shape on its way. Made while the graphics driver still works on the scene's
 * programs, one waits for all of them, and the whole page with it (14 s on the owner's computer, 0.1 s into the opening,
 * though the scene had long been drawn). So the preloader rehearses what the page will draw, out of sight
 * (components/Rehearsal.tsx): before the scene asks for its programs, and once more under the still picture before it
 * opens, where a wait that is still left shows as one more second at the last line. Client only.
 */

/** The cover's ground while the page under it is drawn too: 254 of 255, which nobody sees, but no longer opaque. */
export const veil = 0.996;

const seconds = 0.25;

/** After a rehearsal the page must have drawn so many frames in a row within this time each, or so many in all where every frame is slow. */
const proof = { inRow: 6, within: 100, inAll: 12 } as const;

/** Milliseconds after which the scene no longer waits: a page opened in a background tab draws nothing, and should load there all the same. */
const patience = 1500;

let resolve: () => void = () => undefined;

/** Settles once the browser has its own programs, or has had its time, so the scene may ask for its. */
export const rehearsed = new Promise<void>((done) => {
  resolve = done;
});

export function markRehearsed(): void {
  resolve();
}

/** Lets the scene wait no longer than that for the first rehearsal. */
export function limitRehearsal(): void {
  window.setTimeout(resolve, patience);
}

/** How far the preloader's own name moves in a rehearsal, in CSS pixels, and how much its count fades: too little to be seen. */
const unseen = { x: 0.02, y: 0.015, opacity: 0.99 } as const;

/**
 * Plays every way of drawing once, on the stage and on what stands over it (`seen`: what will move, then what will fade),
 * since the browser also makes a program for what it draws alone or together, and calls back when the page has run
 * smoothly after it.
 */
export function rehearse(stage: Element, seen: { moves: readonly Element[]; fades: readonly Element[] }, done: () => void): () => void {
  let last = performance.now();
  let inRow = 0;
  let inAll = 0;
  const prove = () => {
    const now = performance.now();
    inRow = now - last < proof.within ? inRow + 1 : 0;
    inAll += 1;
    last = now;
    if (inRow < proof.inRow && inAll < proof.inAll) return;
    gsap.ticker.remove(prove);
    done();
  };
  const timeline = gsap.timeline({
    defaults: { duration: seconds, ease: "none" },
    onComplete: () => {
      last = performance.now();
      gsap.ticker.add(prove);
    },
  });
  timeline
    .fromTo(stage.querySelectorAll("[data-rehearse~=fades]"), { opacity: 0.2 }, { opacity: 0.8 }, 0)
    .fromTo(stage.querySelectorAll("[data-rehearse~=moves]"), { x: 0, y: 0, scale: 1.4 }, { x: -120.3, y: 60.7, scale: 1 }, 0)
    .fromTo(stage.querySelectorAll("[data-rehearse~=glides]"), { x: 0, y: 0 }, { x: 30.3, y: 20.7 }, 0)
    .fromTo(stage.querySelectorAll("[data-rehearse~=fills]"), { scaleY: 0.013 }, { scaleY: 0.87 }, 0)
    .to(seen.moves, { x: unseen.x, y: unseen.y, clearProps: "transform" }, 0)
    .to(seen.fades, { opacity: unseen.opacity, clearProps: "opacity" }, 0);
  return () => {
    timeline.kill();
    gsap.ticker.remove(prove);
  };
}
