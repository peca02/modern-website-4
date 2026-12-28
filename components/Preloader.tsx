"use client";

import { useRef } from "react";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { underFog, watchJumps } from "@/lib/jump";
import { coverLateScene, loadSnapshot } from "@/lib/loadClock";
import { pageColour } from "@/lib/pageTone";
import { nightLuminance, relativeLuminance, rgbOf, rgbToCss } from "@/lib/palette";
import { openingTone } from "@/lib/place";
import { tiers } from "@/lib/quality";
import { createSeaLines } from "@/lib/seaLines";
import { store } from "@/lib/store";
import { smoothstep } from "@/lib/track";

/** How the lines follow the loading: seconds they lag behind it, the least they take from the horizon to the visitor, and the share at which they have all come. */
const follow = { lag: 0.4, least: 1, whole: 0.96 } as const;

/** Seconds in which the sea comes to rest before the scene's first draws, and wakes again as the page opens. */
const rests = { falls: 0.9, wakes: 1.2 } as const;

/** Nearer to the story's start than this the page opens out of the lines; elsewhere they lift off it like the fog of a jump. */
const startWithin = 0.02;

/** When the hero's text and then the header enter, as shares of the opening. */
const enters = { text: 0.62, header: 0.74 } as const;

/** The ground gives way to the scene over this share of the opening, while the scene's own fog is still dense. */
const groundGoes = 0.5;

/** Seconds in which the rings under the pointer rise and fall, and in which they follow it. */
const ripples = { rise: 0.3, follow: 0.1 } as const;

const maxDpr = 2;

const day = rgbOf("chartInk");
const night = rgbOf("lamp");

/** How much of the way to a new value is gone after some seconds, for something that eases toward it. */
const eased = (seconds: number, lag: number) => 1 - Math.exp(-seconds / lag);

/**
 * The preloader (docs/ART_DIRECTION.md, Site-wide elements): over the page colour the first frame's sea and rock come in
 * lines from the horizon to the visitor (lib/seaLines.ts), as far as the site has really loaded (lib/loadClock.ts) and
 * never on a timer; only their waves go on, on the scene's own clock, which the scene then takes over. Once everything is
 * loaded and the page stands where it opens, at the story's start the lines sink into the real sea while the scene's fog
 * thins (store.opening.cleared), then the hero's text enters and the header last; anywhere else, without the scene, or
 * when the loading has stalled the whole lifts off the page. The page takes the scroll from the moment either begins.
 * With reduced motion the lines stand still and give way to the page at once. app/layout.tsx covers the page before the
 * first paint (lib/holdPage.ts); it publishes its state on <html> as data-preloader, held, opening or lifting, released, and how far the lines
 * have come as data-share, 0 to 1.
 */
export function Preloader() {
  const root = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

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
      return uncover;
    }

    const lines = createSeaLines(store.ship);
    const pointer = { x: 0, y: 0, level: 0 };
    const jumped = watchJumps();
    let tone = openingTone();
    let share = 0;
    /** How far the sea has come to rest, 0 to 1. */
    let rest = 0;
    let drawn = false;
    let shown = "";
    let clock = store.clock.time;
    let going: gsap.core.Animation | null = null;

    const measure = () => {
      const { width, height } = layer.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      surface.width = Math.round(width * dpr);
      surface.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      lines.resize(width, height);
    };

    const release = () => {
      gsap.ticker.remove(tick);
      window.removeEventListener("resize", measure);
      store.opening.texts = true;
      store.opening.cleared = 1;
      store.opening.hush = false;
      store.opening.pace = 1;
      html.dataset.preloader = "released";
      html.style.removeProperty("--color-opening");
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
        },
        undefined,
        enters.text * duration.tide,
      );
      timeline.to(store.opening, { pace: 1, duration: rests.wakes, ease: ease.flat }, 0);
      // A visitor who has already come to it with the keyboard keeps it.
      if (header && !header.matches(":has(:focus-visible)")) {
        gsap.set(header, { opacity: 0 });
        timeline.to(header, { opacity: 1, duration: duration.set, ease: ease.set, clearProps: "opacity" }, enters.header * duration.tide);
      }
      going = timeline;
      html.dataset.preloader = "opening";
    };

    /** The lines lift off the page, which stands whole under them. */
    const lift = () => {
      const { ease, duration } = motion();
      store.opening.texts = true;
      store.opening.pace = 1;
      going = gsap.to(layer, { opacity: 0, duration: store.motion === "still" ? duration.beat : duration.set, ease: ease.set, onComplete: release, clearProps: "opacity" });
      html.dataset.preloader = "lifting";
    };

    const tick = (_time: number, delta: number) => {
      const seconds = delta / 1000;
      const { progress, released, scene } = loadSnapshot();
      const still = store.motion === "still";
      const { position } = store.story;
      if (jumped()) {
        if (html.dataset.preloader === "opening") {
          going?.totalProgress(1);
          return;
        }
        tone = store.page.mix;
        html.style.setProperty("--color-opening", rgbToCss(pageColour(tone)));
      }

      // The first draws can hold up all that moves on the page (scene/Readiness.tsx), so the sea lies still before they do.
      if (store.opening.hush && !going) {
        rest = still ? 1 : Math.min(rest + seconds / rests.falls, 1);
        store.opening.pace = 1 - smoothstep(0, 1, rest);
      }
      const resting = rest === 1 && !going;

      // Until the scene draws, the clock its sea lives on runs here.
      if (!store.clock.frozen && !still && store.clock.time === clock) store.clock.time += seconds * store.opening.pace;
      clock = store.clock.time;

      if (still || store.clock.frozen) share = progress;
      else if (!resting || released) share = Math.min(share + Math.min((progress - share) * eased(seconds, follow.lag), seconds / follow.least), 1);

      const come = share.toFixed(2);
      if (come !== shown) layer.dataset.share = come;
      shown = come;

      const atStart = position < startWithin;
      if (released && !going) {
        if (store.clock.frozen) {
          release();
          return;
        }
        if (released !== "loaded" || still) lift();
        else if (share >= follow.whole) {
          if (atStart && scene === "ready") open();
          else lift();
        }
      }

      const { inside, x, y } = store.pointer;
      const near = eased(seconds, ripples.follow);
      const level = inside && !still ? 1 - rest : 0;
      pointer.x = pointer.level < 0.01 ? x : pointer.x + (x - pointer.x) * near;
      pointer.y = pointer.level < 0.01 ? y : pointer.y + (y - pointer.y) * near;
      pointer.level += (level - pointer.level) * eased(seconds, ripples.rise);

      const { cleared } = store.opening;
      const opening = html.dataset.preloader === "opening";
      const leave = opening ? cleared : 0;
      if (ground.current) ground.current.style.opacity = String(1 - smoothstep(0, groundGoes, leave));
      // At rest nothing changes, and what is not drawn anew leaves the graphics card to the scene.
      if (resting && drawn && !released) return;
      drawn = resting;
      lines.draw(context, {
        position: opening || atStart ? position : 0,
        time: still ? 0 : store.clock.time,
        share,
        leave,
        swell: 1 - smoothstep(0, 1, rest),
        waveCount: tiers[store.tier].waves,
        pointer: { ...pointer, level: pointer.level * (1 - leave) },
        ink: relativeLuminance(pageColour(tone)) < nightLuminance ? night : day,
        ship: store.ship,
      });
    };

    measure();
    window.addEventListener("resize", measure);
    gsap.ticker.add(tick);
    return () => {
      going?.kill();
      gsap.ticker.remove(tick);
      window.removeEventListener("resize", measure);
      uncover();
    };
  });

  return (
    <div
      ref={root}
      aria-hidden="true"
      data-cover=""
      className="pointer-events-none fixed inset-0 -z-10 hidden touch-none covering:z-30 covering:block opening:block held:pointer-events-auto"
    >
      <div ref={ground} className="absolute inset-0 bg-opening" />
      <canvas ref={canvas} className="absolute inset-0 size-full" />
    </div>
  );
}
