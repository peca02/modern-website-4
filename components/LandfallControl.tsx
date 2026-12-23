"use client";

import { useId, useRef } from "react";
import { at, shipTurn, thresholds } from "@/lib/beats";
import { landfallControl } from "@/lib/content";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { holdfastLight, seaLights } from "@/lib/light";
import { store, type LandfallAnswer } from "@/lib/store";

const landfall = at("landfall", 0);

/**
 * Landfall's question (docs/ART_DIRECTION.md, Signature moments 6): which of the three lights on the horizon is
 * Holdfast. A fieldset of native radios, named by where each light stands; the rhythm that tells them apart is said
 * only to assistive technology, as each option's description. It answers from when the visitor stands at the ship's
 * rail. A wrong answer gets its line and may be changed; the right one is final and turns the ship
 * (store.interaction.shipTurn, over lib/beats.ts shipTurn). Once the story has turned her itself the question is over,
 * until the story comes back before that; going back above Landfall forgets the answer. It writes store.interaction
 * and reads the story every frame through gsap.ticker, never React state.
 */
export function LandfallControl() {
  const id = useId();
  const group = useRef<HTMLFieldSetElement>(null);
  const line = useRef<HTMLParagraphElement>(null);

  useGSAP(() => {
    const groupElement = group.current;
    const lineElement = line.current;
    if (!groupElement || !lineElement) return;
    const options = Array.from(groupElement.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
    const { interaction } = store;
    let chosen: number | null = null;
    let shown = "";
    let tween: gsap.core.Tween | null = null;

    const stateAt = (position: number): LandfallAnswer => {
      if (chosen === holdfastLight) return "right";
      if (position >= thresholds.landfallTurn[1]) return "skipped";
      return chosen === null ? "none" : "wrong";
    };

    const lineFor = (answer: LandfallAnswer): string => {
      if (answer === "right") return landfallControl.right;
      const light = chosen === null ? undefined : seaLights[chosen];
      return answer === "wrong" && light ? landfallControl.wrong(light.character) : "";
    };

    const onChange = () => {
      const index = options.findIndex((option) => option.checked);
      if (index < 0 || chosen === holdfastLight) return;
      chosen = index;
      if (index !== holdfastLight) return;
      if (store.motion === "still") {
        interaction.shipTurn = 1;
        return;
      }
      tween = gsap.to(interaction, { shipTurn: 1, duration: shipTurn.seconds, ease: motion().ease.flat });
    };

    const tick = () => {
      const position = store.story.position;
      if (position < landfall && chosen !== null) {
        tween?.kill();
        tween = null;
        chosen = null;
        interaction.shipTurn = 0;
      }
      const answer = stateAt(position);
      interaction.landfall = answer;
      const open = position >= thresholds.aboard[0] && (answer === "none" || answer === "wrong");
      options.forEach((option, index) => {
        // The right answer stays enabled, so the keyboard focus on it is kept.
        const disabled = !open && !(answer === "right" && index === holdfastLight);
        if (option.disabled !== disabled) option.disabled = disabled;
        // Also undoes a choice the browser restored after a reload.
        if (option.checked !== (index === chosen)) option.checked = index === chosen;
      });
      const text = lineFor(answer);
      if (text !== shown) {
        shown = text;
        lineElement.textContent = text;
      }
    };

    groupElement.addEventListener("change", onChange);
    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      tween?.kill();
      groupElement.removeEventListener("change", onChange);
    };
  });

  return (
    <fieldset ref={group} data-landfall-control="" className="min-w-0">
      <legend className="type-body mb-4 max-w-measure">{landfallControl.question}</legend>
      {seaLights.map((light, index) => (
        <div key={light.rhythm} className="relative">
          <label className="type-ui group flex w-fit items-center gap-3 py-2.5 pr-2 has-enabled:cursor-pointer">
            <input
              type="radio"
              name={id}
              value={index}
              disabled
              aria-describedby={`${id}-${index}`}
              className="size-5 shrink-0 appearance-none border border-current checked:bg-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current enabled:cursor-pointer enabled:group-hover:inset-ring-1 enabled:group-active:translate-y-px wide:focus-visible:outline-light"
            />
            {landfallControl.options[index]}
          </label>
          <span id={`${id}-${index}`} className="sr-only">
            {landfallControl.rhythm(light.character)}
          </span>
        </div>
      ))}
      <p ref={line} role="status" className="type-reading mt-2 min-h-lh" />
    </fieldset>
  );
}
