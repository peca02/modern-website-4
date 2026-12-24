"use client";

import { useId, useRef } from "react";
import { thresholds } from "@/lib/beats";
import { closingHeight, closingProgress, closingShown } from "@/lib/build";
import { stoneControl } from "@/lib/content";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { store } from "@/lib/store";
import { clamp01 } from "@/lib/track";

/**
 * "Lower the stone" (docs/ART_DIRECTION.md, Signature moments 2): a real range input over a chart box drawn as a
 * gauge of the stone's travel, from hanging (top) to set in its seat (bottom). Its value is the stone's height in
 * percent of its travel, so the arrow keys move it the way they read: down lowers it, Home sets it. A pointer or a
 * touch drags it down the box. The stone lowers itself as the chapter scrolls on; the visitor can lower it faster
 * but not hold it higher than that (lib/build.ts closingProgress). Scrolling back to where it does not hang yet resets
 * the control. It writes store.interaction and reads the story every frame through gsap.ticker, never React state.
 */
export function StoneControl() {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLParagraphElement>(null);

  useGSAP(() => {
    const boxElement = box.current;
    const field = input.current;
    if (!boxElement || !field) return;
    const { interaction } = store;
    const shown = { progress: -1, text: "", disabled: true };
    let target = 0;
    let dragging = false;
    let tween: gsap.core.Tween | null = null;

    const lower = (to: number) => {
      const wanted = clamp01(to);
      // With reduced motion the stone has two states: any move down sets it, any move up lifts it.
      if (store.motion !== "still") target = wanted;
      else if (wanted !== target) target = wanted > target ? 1 : 0;
      interaction.stoneTouched = true;
      tween?.kill();
      tween = null;
      if (store.motion === "still") {
        interaction.stone = target;
        return;
      }
      const { duration, ease } = motion();
      tween = gsap.to(interaction, { stone: target, duration: duration.beat, ease: ease.set });
    };

    const onInput = () => lower(1 - Number(field.value) / 100);
    const fromPointer = (event: PointerEvent) => {
      const rect = boxElement.getBoundingClientRect();
      lower((event.clientY - rect.top) / Math.max(rect.height, 1));
    };
    const onPointerDown = (event: PointerEvent) => {
      if (field.disabled || event.button !== 0) return;
      event.preventDefault();
      dragging = true;
      boxElement.setPointerCapture(event.pointerId);
      field.focus({ preventScroll: true });
      fromPointer(event);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (dragging) fromPointer(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      dragging = false;
      if (boxElement.hasPointerCapture(event.pointerId)) boxElement.releasePointerCapture(event.pointerId);
    };

    const tick = () => {
      const position = store.story.position;
      if (position < thresholds.stoneAutoStart && (interaction.stoneTouched || target !== 0 || interaction.stone !== 0)) {
        tween?.kill();
        tween = null;
        target = 0;
        dragging = false;
        interaction.stone = 0;
        interaction.stoneTouched = false;
      }
      const progress = closingShown(closingProgress(position, target), store.motion === "still");
      const disabled = position < thresholds.stoneAutoStart || position >= thresholds.stoneAutoSet;
      if (disabled !== shown.disabled) {
        field.disabled = disabled;
        shown.disabled = disabled;
      }
      if (progress !== shown.progress) {
        shown.progress = progress;
        field.value = String(Math.round(100 * (1 - progress)));
        if (fill.current) fill.current.style.transform = `scaleY(${progress})`;
        if (marker.current) marker.current.style.transform = `translateY(${100 * progress}%)`;
      }
      const text =
        position < thresholds.stoneAutoStart
          ? stoneControl.waiting
          : progress >= 1
            ? stoneControl.set
            : stoneControl.hanging(closingHeight(progress).toFixed(2));
      if (text !== shown.text) {
        shown.text = text;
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
      field.removeEventListener("input", onInput);
      boxElement.removeEventListener("pointerdown", onPointerDown);
      boxElement.removeEventListener("pointermove", onPointerMove);
      boxElement.removeEventListener("pointerup", onPointerUp);
      boxElement.removeEventListener("pointercancel", onPointerUp);
    };
  });

  return (
    <div className="flex items-stretch gap-4">
      <div
        ref={box}
        data-stone-control=""
        className="relative h-28 w-10 shrink-0 touch-none border border-current has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-current has-enabled:cursor-ns-resize has-enabled:hover:inset-ring-1 has-enabled:active:translate-y-px"
      >
        <div ref={fill} className="absolute inset-0 origin-top bg-light" style={{ transform: "scaleY(0)" }} />
        <div className="absolute inset-x-0 top-0 bottom-0.5">
          <div ref={marker} className="h-full" style={{ transform: "translateY(0%)" }}>
            <div className="h-0.5 bg-current" />
          </div>
        </div>
        <input
          ref={input}
          id={id}
          type="range"
          min={0}
          max={100}
          step={1}
          defaultValue={100}
          disabled
          aria-orientation="vertical"
          aria-valuetext={stoneControl.waiting}
          className="pointer-events-none absolute inset-0 h-full w-full appearance-none opacity-0"
        />
      </div>
      <div className="flex flex-col justify-between">
        <label htmlFor={id} className="type-ui">
          {stoneControl.label}
        </label>
        <p ref={reading} className="type-reading" aria-hidden="true">
          {stoneControl.waiting}
        </p>
      </div>
    </div>
  );
}
