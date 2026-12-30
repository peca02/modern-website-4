"use client";

import { useRef } from "react";
import { CursorRing, cursorRing } from "@/components/CursorRing";
import { cursorDot, type CursorTone } from "@/lib/cursorDot";
import { gsap, useGSAP } from "@/lib/gsap";
import { pointsAtDark } from "@/lib/ground";
import { loadSnapshot } from "@/lib/loadClock";
import { store } from "@/lib/store";
import { chapterListId } from "@/lib/story";

/** How much larger the ring is over what can be used, and while pressed. */
const sizes = { over: 1.35, pressed: 0.86 } as const;

/** Time constants in seconds: how the ring follows the dot, changes its size, and comes and goes with the pointer. */
const follow = { place: 0.05, size: 0.07, shown: 0.05 } as const;

/** What answers a click or a drag; a control outside its part of the story is closed (lib/controlPlace.ts) and does not. */
const usable = 'a[href], button, :is([data-stone-control], [data-crank-control], label):has(input:enabled:not([aria-disabled="true"]))';

/**
 * The visitor's cursor (docs/ART_DIRECTION.md, Site-wide elements): a dot the system draws (app/globals.css cursor-dot) in a
 * thin ring that follows it a little late, larger over what can be used and drawn in while pressed, chart-ink over light
 * and lamp over dark (lib/ground.ts pointsAtDark). Only for a precise pointer and over the live scene; before it, without it
 * and for touch the native cursor stays. While the phones' list covers the page the ring joins it in the browser's top
 * layer. Moved on gsap.ticker, never React state.
 */
export function Cursor() {
  const layer = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const element = layer.current;
    if (!element) return;
    const html = document.documentElement;
    const circles = element.querySelectorAll("circle");
    const precise = window.matchMedia("(hover: hover) and (pointer: fine)");
    /** The pointer: what stands under it, whether it is pressed, and whether it has none of this cursor now: a finger, or the native one over the page's scrollbar and while the browser drags a link away. */
    const hand: { under: Element | null; pressed: boolean; native: boolean } = { under: null, pressed: false, native: false };
    const state = { x: 0, y: 0, size: 1, shown: 0 };
    const written = { transform: "", radius: "", opacity: "" };
    let tone: CursorTone | null = null;
    let density = 0;
    let dots: Readonly<Record<CursorTone, string>> | null = null;

    const onPointer = (event: PointerEvent) => {
      hand.under = event.target instanceof Element ? event.target : null;
      hand.pressed = event.buttons !== 0;
      hand.native = event.pointerType === "touch" || event.clientX >= html.clientWidth;
    };
    // The browser takes the pointer over and tells no more of it until it is let go.
    const onCancel = () => {
      hand.native = true;
    };
    const onToggle = (event: Event) => {
      if (!(event.target instanceof HTMLElement) || event.target.id !== chapterListId) return;
      if (event.target.matches(":popover-open")) element.showPopover();
      else if (element.matches(":popover-open")) element.hidePopover();
    };

    const wear = (next: CursorTone | null) => {
      if (next !== null && (dots === null || density !== store.viewport.dpr)) {
        density = store.viewport.dpr;
        dots = { ink: cursorDot("ink", density), lamp: cursorDot("lamp", density) };
        tone = null;
      }
      if (next === tone) return;
      tone = next;
      if (next === null || dots === null) {
        html.removeAttribute("data-cursor");
        return;
      }
      html.style.setProperty("--cursor-dot", dots[next]);
      html.dataset.cursor = next;
      element.toggleAttribute("data-dark", next === "lamp");
    };

    const tick = (_time: number, delta: number) => {
      const { preloader } = html.dataset;
      const live = precise.matches && loadSnapshot().scene === "ready" && (preloader === "opening" || preloader === "released");
      if (!live) {
        wear(null);
        state.shown = 0;
        return;
      }
      wear(pointsAtDark(hand.under) ? "lamp" : "ink");

      const { x, y, inside } = store.pointer;
      const shown = inside && !hand.native ? 1 : 0;
      if (shown === 0 && state.shown === 0) return;
      const still = store.motion === "still";
      const near = (seconds: number) => (still ? 1 : 1 - Math.exp(-delta / 1000 / seconds));
      const size = (hand.under?.closest(usable) ? sizes.over : 1) * (hand.pressed ? sizes.pressed : 1);
      // One that comes in stands on the dot at once, instead of flying there from where it was last seen.
      const arrives = state.shown === 0;
      state.x = arrives ? x : gsap.utils.interpolate(state.x, x, near(follow.place));
      state.y = arrives ? y : gsap.utils.interpolate(state.y, y, near(follow.place));
      if (Math.hypot(x - state.x, y - state.y) < 0.05) Object.assign(state, { x, y });
      state.size = arrives ? size : gsap.utils.interpolate(state.size, size, near(follow.size));
      state.shown = gsap.utils.interpolate(state.shown, shown, near(follow.shown));
      if (Math.abs(state.shown - shown) < 0.01) state.shown = shown;

      const transform = `translate(${(state.x - cursorRing.reach).toFixed(2)}px, ${(state.y - cursorRing.reach).toFixed(2)}px)`;
      const radius = (cursorRing.radius * state.size).toFixed(2);
      const opacity = state.shown.toFixed(2);
      if (transform !== written.transform) element.style.transform = transform;
      if (opacity !== written.opacity) element.style.opacity = opacity;
      if (radius !== written.radius) for (const circle of circles) circle.setAttribute("r", radius);
      Object.assign(written, { transform, radius, opacity });
    };

    for (const type of ["pointermove", "pointerover", "pointerdown", "pointerup"] as const) window.addEventListener(type, onPointer, { capture: true, passive: true });
    window.addEventListener("pointercancel", onCancel, true);
    document.addEventListener("toggle", onToggle, true);
    gsap.ticker.add(tick);
    return () => {
      for (const type of ["pointermove", "pointerover", "pointerdown", "pointerup"] as const) window.removeEventListener(type, onPointer, true);
      window.removeEventListener("pointercancel", onCancel, true);
      document.removeEventListener("toggle", onToggle, true);
      gsap.ticker.remove(tick);
      wear(null);
    };
  });

  return (
    <div
      ref={layer}
      data-cursor-ring=""
      popover="manual"
      aria-hidden="true"
      className="group pointer-events-none fixed inset-auto top-0 left-0 z-50 m-0 hidden size-12 border-0 bg-transparent p-0 opacity-0 will-change-transform own-cursor:block"
    >
      <CursorRing />
    </div>
  );
}
