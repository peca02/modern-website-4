"use client";

import { useId, useRef } from "react";
import { at, textSpan, thresholds } from "@/lib/beats";
import { crankPerTurn, crankWound } from "@/lib/build";
import { crankControl } from "@/lib/content";
import { controlPlace } from "@/lib/controlPlace";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { onJumpInto } from "@/lib/jump";
import { store } from "@/lib/store";

const firstLight = at("first-light", 0);
/** The dial in CSS pixels: the box (size-28) and the circle inside it. */
const dial = { size: 112, radius: 44 } as const;
const centre = dial.size / 2;
/** Nearer the centre than this a pointer's angle is too coarse to follow. */
const deadRadius = 6;

/** The wound share as a sector of the circle from twelve o'clock, clockwise; empty at 0. */
function sectorPath(share: number): string {
  if (share <= 0) return "";
  const angle = 2 * Math.PI * Math.min(share, 0.99999);
  const x = centre + dial.radius * Math.sin(angle);
  const y = centre - dial.radius * Math.cos(angle);
  return `M ${centre} ${centre} L ${centre} ${centre - dial.radius} A ${dial.radius} ${dial.radius} 0 ${share > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)} Z`;
}

/** The angle a pointer turned since the last one, in (−π, π], positive clockwise on screen. */
function turned(from: number, to: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta <= -Math.PI) delta += 2 * Math.PI;
  return delta;
}

/**
 * "Wind the clockwork" (docs/ART_DIRECTION.md, Signature moments 5): a real range input (role slider, 0 to 100) under a
 * square chart box drawn as a dial: the wound share a sector of its circle in the accent, the crank's arm a 2 px line
 * that turns once for every crankPerTurn. A pointer or a touch turning round the dial's centre winds it (clockwise
 * winds, counter-clockwise lets it back); the native keys give arrows, Page Up and Down, Home and End. The keeper winds
 * it as the chapter scrolls on; the visitor can wind it further but not let it run below the keeper's winding
 * (lib/build.ts crankWound). Once full it stays full and the control is closed until the story goes back above First
 * light, or jumps into it, which resets it; Tab reaches it from anywhere and takes the page to where it answers
 * (lib/controlPlace.ts). It writes store.interaction and reads the story every frame through gsap.ticker, never React
 * state.
 */
export function CrankControl() {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const sector = useRef<SVGPathElement>(null);
  const arm = useRef<SVGLineElement>(null);
  const reading = useRef<HTMLParagraphElement>(null);

  useGSAP(() => {
    const boxElement = box.current;
    const field = input.current;
    if (!boxElement || !field) return;
    const { interaction } = store;
    const shown = { wound: -1, percent: -1 };
    const place = controlPlace([field], "first-light", [thresholds.crankEnabled, textSpan("first-light")[1]]);
    /**
     * The visitor's own winding, 0 to 100; interaction.crank follows it (over a beat for keys, at once for a drag). A
     * winding at or below the keeper's counts as none, so scrolling back after letting the crank go to the keeper's
     * winding leaves the keeper's alone.
     */
    let target = 0;
    /** A drag in progress: its pointer, its last angle and the winding it has turned to, never below the keeper's. */
    let dragging: { pointer: number; angle: number | null; wound: number } | null = null;
    let tween: gsap.core.Tween | null = null;

    const reset = () => {
      tween?.kill();
      tween = null;
      target = 0;
      dragging = null;
      interaction.crank = 0;
      interaction.crankTouched = false;
    };
    const forgetJump = onJumpInto("first-light", reset);

    const keeperAt = () => crankWound(store.story.position, 0, store.motion === "still");

    const wind = (to: number, travel: boolean) => {
      const wanted = Math.min(Math.max(to, 0), 100);
      target = wanted > keeperAt() ? wanted : 0;
      interaction.crankTouched = true;
      tween?.kill();
      tween = null;
      if (!travel || store.motion === "still") {
        interaction.crank = target;
        return;
      }
      const { duration, ease } = motion();
      tween = gsap.to(interaction, { crank: target, duration: duration.beat, ease: ease.set });
    };

    const angleOf = (event: PointerEvent): number | null => {
      const rect = boxElement.getBoundingClientRect();
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = event.clientY - (rect.top + rect.height / 2);
      return Math.hypot(dx, dy) < deadRadius ? null : Math.atan2(dy, dx);
    };

    const onInput = () => {
      if (place.open) wind(Number(field.value), true);
      else field.value = String(shown.percent);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!place.open || event.button !== 0) return;
      event.preventDefault();
      boxElement.setPointerCapture(event.pointerId);
      field.focus({ preventScroll: true });
      dragging = { pointer: event.pointerId, angle: angleOf(event), wound: Math.max(target, keeperAt()) };
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging || event.pointerId !== dragging.pointer) return;
      const angle = angleOf(event);
      if (angle !== null && dragging.angle !== null) {
        const added = (crankPerTurn * turned(dragging.angle, angle)) / (2 * Math.PI);
        dragging.wound = Math.min(Math.max(dragging.wound + added, keeperAt()), 100);
        wind(dragging.wound, false);
      }
      dragging.angle = angle;
    };
    const onPointerUp = (event: PointerEvent) => {
      if (dragging?.pointer === event.pointerId) dragging = null;
      if (boxElement.hasPointerCapture(event.pointerId)) boxElement.releasePointerCapture(event.pointerId);
    };

    const tick = () => {
      const position = store.story.position;
      const still = store.motion === "still";
      if (position < firstLight && (interaction.crankTouched || target !== 0 || interaction.crank !== 0)) reset();
      const wound = crankWound(position, interaction.crank, still);
      // Full is where the climax plays: it stays full, whoever wound it, until the story goes back above First light.
      if (wound >= 100 && target < 100) {
        tween?.kill();
        tween = null;
        target = 100;
        interaction.crank = 100;
      }
      place.update(position >= thresholds.crankEnabled && wound < 100);
      if (!place.open) dragging = null;
      if (wound !== shown.wound) {
        shown.wound = wound;
        sector.current?.setAttribute("d", sectorPath(wound / 100));
        arm.current?.setAttribute("transform", `rotate(${((360 * wound) / crankPerTurn) % 360} ${centre} ${centre})`);
      }
      // The value and its text give where the visitor's winding is going, so held keys step on from it.
      const percent = Math.floor(crankWound(position, target, still) + 1e-6);
      if (percent !== shown.percent) {
        shown.percent = percent;
        field.value = String(percent);
        const text = crankControl.wound(percent);
        field.setAttribute("aria-valuetext", text);
        if (reading.current) reading.current.textContent = text;
      }
    };

    field.addEventListener("input", onInput);
    boxElement.addEventListener("pointerdown", onPointerDown);
    boxElement.addEventListener("pointermove", onPointerMove);
    boxElement.addEventListener("pointerup", onPointerUp);
    boxElement.addEventListener("pointercancel", onPointerUp);
    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
      place.release();
      forgetJump();
      field.removeEventListener("input", onInput);
      boxElement.removeEventListener("pointerdown", onPointerDown);
      boxElement.removeEventListener("pointermove", onPointerMove);
      boxElement.removeEventListener("pointerup", onPointerUp);
      boxElement.removeEventListener("pointercancel", onPointerUp);
    };
  });

  return (
    <div data-text="course" className="flex items-stretch gap-4 scriptless:hidden">
      <div
        ref={box}
        data-crank-control=""
        className="group relative size-28 shrink-0 touch-none border border-current has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-light not-has-aria-disabled:cursor-grab not-has-aria-disabled:hover:inset-ring-1 not-has-aria-disabled:active:translate-y-px not-has-aria-disabled:active:cursor-grabbing"
      >
        <svg
          viewBox={`0 0 ${dial.size} ${dial.size}`}
          className="absolute inset-0 size-full overflow-visible"
          aria-hidden="true"
        >
          <path ref={sector} d="" className="fill-light" />
          <circle
            cx={centre}
            cy={centre}
            r={dial.radius}
            vectorEffect="non-scaling-stroke"
            className="fill-none stroke-current stroke-1 group-not-has-aria-disabled:group-hover:stroke-2"
          />
          <line
            ref={arm}
            x1={centre}
            y1={centre}
            x2={centre}
            y2={centre - dial.radius}
            vectorEffect="non-scaling-stroke"
            className="stroke-current stroke-2"
          />
        </svg>
        <input
          ref={input}
          id={id}
          type="range"
          min={0}
          max={100}
          step={1}
          defaultValue={0}
          aria-disabled="true"
          aria-valuetext={crankControl.wound(0)}
          className="pointer-events-none absolute inset-0 h-full w-full appearance-none opacity-0"
        />
      </div>
      <div className="flex flex-col justify-between">
        <label htmlFor={id} className="type-ui">
          {crankControl.label}
        </label>
        <p ref={reading} className="type-reading" aria-hidden="true">
          {crankControl.wound(0)}
        </p>
      </div>
    </div>
  );
}
