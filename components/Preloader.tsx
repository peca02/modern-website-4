"use client";

import { useRef } from "react";
import { FlareMark } from "@/components/FlareMark";
import { Rehearsal } from "@/components/Rehearsal";
import { hero, preloader } from "@/lib/content";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { underFog, watchJumps } from "@/lib/jump";
import { coverLateScene, loadSnapshot } from "@/lib/loadClock";
import { pageColour } from "@/lib/pageTone";
import { nightLuminance, relativeLuminance, rgbOf, rgbToCss } from "@/lib/palette";
import { openingTone } from "@/lib/place";
import { tiers } from "@/lib/quality";
import { limitRehearsal, markRehearsed, rehearse, veil } from "@/lib/rehearsal";
import { createSeaLines, lineSteps } from "@/lib/seaLines";
import { store } from "@/lib/store";
import { chapterStands } from "@/lib/texts";
import { smoothstep } from "@/lib/track";

/** Lines a second: at least this many while any waits, quicker the more wait, and never so quick that they come all at once. */
const pace = { least: 7, perWaiting: 3, most: 64 } as const;

/** Seconds the drawing takes to come alive once everything is ready, those its waves take to reach their pace, and how long the full count still stands. */
const waking = { lasts: 1.3, gathers: 0.9, count: 0.35 } as const;

/** The moment on the scene's clock at which the drawing stands: the rock clear of the swell, a long crest before it. Seconds. */
const stands = 9.15;

/** Nearer to the story's start than this the page opens out of the lines; elsewhere they lift off it like the fog of a jump. */
const startWithin = 0.02;

/** As shares of the opening: when the name sets off for the hero's place and how long it is on its way, and when the text round it and then the header enter. */
const enters = { name: 0.04, way: 0.58, text: 0.62, header: 0.74 } as const;

/** The ground gives way to the scene over this share of the opening, while the scene's own fog is still dense. */
const groundGoes = 0.5;

/** Seconds in which the rings under the pointer rise and fall, and in which they follow it. */
const ripples = { rise: 0.3, follow: 0.1 } as const;

const maxDpr = 2;

const day = rgbOf("chartInk");
const night = rgbOf("lamp");

/** How much of the way to a new value is gone after some seconds, for something that eases toward it. */
const eased = (seconds: number, lag: number) => 1 - Math.exp(-seconds / lag);

/** The way that carries one element onto another, whose size it then has. */
function wayOnto(element: Element, place: Element): { x: number; y: number; scale: number } {
  const from = element.getBoundingClientRect();
  const to = place.getBoundingClientRect();
  return { x: to.left - from.left, y: to.top - from.top, scale: (Number(gsap.getProperty(element, "scaleY")) * to.height) / from.height };
}

/**
 * The preloader (docs/ART_DIRECTION.md, Site-wide elements): over the page colour the first frame's sea and rock come
 * line by line from the horizon to the visitor (lib/seaLines.ts), as far as the site has really loaded (lib/loadClock.ts)
 * and never on a timer; over the horizon stand the name with its flare and the share of the lines that have come. Until
 * everything is ready nothing moves, and the picture is drawn anew only when a line comes: the graphics driver can hold up
 * the whole page for seconds, which a still drawing shows as a longer wait for its next line and a moving one as a fault.
 * Before the scene asks for its programs, and again before the last line, the page rehearses out of sight what it will draw
 * (lib/rehearsal.ts). Then, at the story's start, the drawing comes alive, on the scene's own clock, and answers the pointer; its lines sink
 * into the real sea while the scene's fog thins (store.opening.cleared), the name goes to its place in the hero and the
 * flare to the header's, then the text round it enters and the header last. Anywhere else, without the scene, or when the
 * loading has stalled the whole lifts off the page. The page takes the scroll from the moment either begins. With reduced
 * motion the lines give way to the page at once. app/layout.tsx covers the page before the first paint (lib/holdPage.ts),
 * and the name stands from then on; it publishes its state on <html> as data-preloader, held, opening or lifting,
 * released, and the share of the lines as data-share, 0 to 1.
 */
export function Preloader() {
  const root = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLDivElement>(null);
  const flare = useRef<HTMLSpanElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const count = useRef<HTMLParagraphElement>(null);

  useGSAP(() => {
    const html = document.documentElement;
    const layer = root.current;
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    // A scene that comes once the page stands open without it is shown under the fog, whatever becomes of that fog.
    const uncover = coverLateScene((show) => {
      underFog(show);
      gsap.delayedCall(1, show);
    });
    if (!layer || !surface || !context || html.dataset.preloader !== "held") {
      store.opening.texts = true;
      markRehearsed();
      return uncover;
    }

    const lines = createSeaLines(store.ship);
    const pointer = { x: 0, y: 0, level: 0 };
    const jumped = watchJumps();
    let tone = openingTone();
    let size = { width: 0, height: 0 };
    let come = 0;
    let due = 0;
    let shown = "";
    /** Seconds since the drawing began to come alive; null while it stands. */
    let awake: number | null = null;
    let going: gsap.core.Animation | null = null;
    let skyLeft = false;
    /** The rehearsal: under way, and whether the last one has been played, before which the last line does not come. */
    let rehearsing: (() => void) | null = null;
    let proven = false;

    const play = (done: () => void) => {
      const { current } = stage;
      if (!current || !flare.current || !name.current || !count.current) {
        done();
        return;
      }
      current.hidden = false;
      shown = "";
      rehearsing = rehearse(current, { moves: [name.current, flare.current], fades: [count.current] }, () => {
        rehearsing = null;
        current.hidden = true;
        shown = "";
        done();
      });
    };

    const measure = () => {
      const { width, height } = layer.getBoundingClientRect();
      // The name's place has moved. A phone's address bar changes the height alone, and the hero keeps its place then.
      if (html.dataset.preloader === "opening" && width !== size.width) {
        going?.totalProgress(1);
        return;
      }
      size = { width, height };
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      surface.width = Math.round(width * dpr);
      surface.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      lines.resize(width, height);
      shown = "";
    };

    const release = () => {
      gsap.ticker.remove(tick);
      window.removeEventListener("resize", measure);
      store.opening.texts = true;
      store.opening.cleared = 1;
      html.dataset.preloader = "released";
      html.style.removeProperty("--color-opening");
      html.removeAttribute("data-dark-opening");
      surface.width = 0;
    };

    /** The scene takes over from the lines where they lie. */
    const open = () => {
      const { ease, duration } = motion();
      const header = document.querySelector("header");
      store.opening.cleared = 0;
      const timeline = gsap.timeline({ onComplete: release });
      timeline.to(store.opening, { cleared: 1, duration: duration.tide, ease: ease.flat }, 0).call(
        () => {
          store.opening.texts = true;
          gsap.set(name.current, { opacity: 0 });
        },
        undefined,
        enters.text * duration.tide,
      );
      // The hero's title takes over from the name in the frame in which it lands; the flare lies on the header's until that has come.
      for (const [moves, place] of [
        [name.current, "[data-hero-name]"],
        [flare.current, "header [data-flare]"],
      ] as const) {
        const target = document.querySelector(place);
        if (!moves || !target) continue;
        timeline.to(moves, { ...wayOnto(moves, target), transformOrigin: "0 0", duration: enters.way * duration.tide, ease: ease.carry }, enters.name * duration.tide);
      }
      // A visitor who has already come to it with the keyboard keeps it.
      if (header && !header.matches(":has(:focus-visible)")) {
        gsap.set(header, { opacity: 0 });
        timeline.to(header, { opacity: 1, duration: duration.set, ease: ease.set, clearProps: "opacity" }, enters.header * duration.tide);
      }
      going = timeline;
      html.dataset.preloader = "opening";
    };

    /** The lines and the name lift off the page, which stands whole under them. */
    const lift = () => {
      const { ease, duration } = motion();
      awake = null;
      store.opening.texts = true;
      going = gsap.to([layer, sky.current], { opacity: 0, duration: store.motion === "still" ? duration.beat : duration.set, ease: ease.set, onComplete: release, clearProps: "opacity" });
      html.dataset.preloader = "lifting";
    };

    const tick = (_time: number, delta: number) => {
      const seconds = delta / 1000;
      const { progress, released, scene } = loadSnapshot();
      const still = store.motion === "still";
      const { position } = store.story;
      const atStart = position < startWithin;
      if (jumped()) {
        if (html.dataset.preloader === "opening") {
          going?.totalProgress(1);
          return;
        }
        tone = store.page.mix;
        const colour = pageColour(tone);
        html.style.setProperty("--color-opening", rgbToCss(colour));
        html.toggleAttribute("data-dark-opening", relativeLuminance(colour) < nightLuminance);
        shown = "";
      }

      if (released === "loaded" && !proven && !rehearsing) {
        play(() => {
          proven = true;
        });
      }
      const waiting = Math.min(Math.floor(progress * lineSteps), proven || store.clock.frozen ? lineSteps : lineSteps - 1) - come;
      if (waiting <= 0) due = 0;
      else {
        due += Math.min(Math.max(waiting * pace.perWaiting, pace.least), pace.most) * seconds;
        const next = still || store.clock.frozen ? waiting : Math.min(Math.floor(due), waiting);
        come += next;
        due = come === lineSteps ? 0 : Math.max(due - next, 0);
      }

      if (released && !going) {
        if (store.clock.frozen) {
          release();
          return;
        }
        if (released !== "loaded") lift();
        else if (come >= lineSteps) {
          if (!atStart || still || scene !== "ready") lift();
          else if (awake === null) {
            awake = 0;
            const { ease, duration } = motion();
            gsap.to(count.current, { opacity: 0, duration: duration.beat, delay: waking.count, ease: ease.lift });
          } else if (awake >= waking.lasts) open();
        }
      }
      if (awake !== null) awake += seconds;

      // The clock the scene's sea lives on stands with the drawing, and gathers way with it.
      const held = html.dataset.preloader === "held";
      if (held && !store.clock.frozen) {
        const past = awake ?? 0;
        store.clock.time = stands + (past < waking.gathers ? past ** 2 / (2 * waking.gathers) : past - waking.gathers / 2);
      }

      const { inside, x, y } = store.pointer;
      const near = eased(seconds, ripples.follow);
      const level = inside && awake !== null ? 1 : 0;
      pointer.x = pointer.level < 0.01 ? x : pointer.x + (x - pointer.x) * near;
      pointer.y = pointer.level < 0.01 ? y : pointer.y + (y - pointer.y) * near;
      pointer.level += (level - pointer.level) * eased(seconds, ripples.rise);

      const opening = html.dataset.preloader === "opening";
      const leave = opening ? store.opening.cleared : 0;
      if (opening && !skyLeft && !chapterStands("low-water")) {
        skyLeft = true;
        const { ease, duration } = motion();
        gsap.to(sky.current, { opacity: 0, duration: duration.beat, ease: ease.lift });
      }

      const state = awake === null ? String(come) : "alive";
      if (state === shown && state !== "alive") return;
      shown = state;
      layer.dataset.share = (come / lineSteps).toFixed(2);
      if (count.current) count.current.textContent = preloader.loading(Math.round((come / lineSteps) * 100));
      if (ground.current) ground.current.style.opacity = String(rehearsing ? veil : 1 - smoothstep(0, groundGoes, leave));

      // On a tall screen the name crosses the lines on its way.
      const box = (opening || rehearsing) && size.height > size.width ? name.current?.getBoundingClientRect() : undefined;
      lines.draw(context, {
        position: opening || atStart ? position : 0,
        time: store.clock.time,
        come,
        alive: smoothstep(0, waking.lasts, awake ?? 0),
        leave,
        waveCount: tiers[store.tier].waves,
        pointer: { ...pointer, level: pointer.level * (1 - leave) },
        clear: box ? { x: box.x, y: box.y, width: box.width, height: box.height, level: rehearsing ? 1 - veil : smoothstep(enters.name, enters.name + enters.way / 2, leave) } : null,
        ink: relativeLuminance(pageColour(tone)) < nightLuminance ? night : day,
        ship: store.ship,
      });
    };

    measure();
    play(markRehearsed);
    limitRehearsal();
    window.addEventListener("resize", measure);
    gsap.ticker.add(tick);
    return () => {
      going?.kill();
      rehearsing?.();
      gsap.ticker.remove(tick);
      window.removeEventListener("resize", measure);
      uncover();
    };
  });

  return (
    <>
      <div
        ref={root}
        aria-hidden="true"
        data-cover=""
        className="pointer-events-none fixed inset-0 -z-10 hidden touch-none covering:z-30 covering:block opening:block held:pointer-events-auto"
      >
        <div ref={stage} hidden className="absolute inset-0">
          <Rehearsal />
        </div>
        <div ref={ground} data-ground="" className="absolute inset-0 bg-opening" />
        <canvas ref={canvas} className="absolute inset-0 size-full" />
      </div>
      <div ref={sky} aria-hidden="true" data-sky="" className="pointer-events-none fixed inset-0 z-30 hidden text-chart-ink dark-opening:text-lamp covering:block opening:block">
        <div className="grid-opening">
          <div className="row-start-2 grid grid-cols-[auto_auto] items-baseline">
            <span ref={flare} data-sky-flare="" className="larger-room larger-flare">
              <FlareMark className="h-full w-auto fill-light" />
            </span>
            <span className="relative">
              <span className="type-display larger-room invisible">{hero.wordmark}</span>
              <span ref={name} data-sky-name="" className="type-display larger absolute top-0 left-0">
                {hero.wordmark}
              </span>
            </span>
            <p ref={count} data-loading="" className="type-log col-start-2">
              {preloader.loading(0)}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
