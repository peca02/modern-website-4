"use client";

import { useId, useRef } from "react";
import { at, shipPassage, shipTurn, shipWay, thresholds } from "@/lib/beats";
import { shipWaySeconds } from "@/lib/build";
import { landfallControl } from "@/lib/content";
import { controlPlace } from "@/lib/controlPlace";
import { gsap, motion, ScrollSmoother, useGSAP } from "@/lib/gsap";
import { onJumpInto } from "@/lib/jump";
import { holdfastLight, notation, seaLights } from "@/lib/light";
import { store, type LandfallAnswer } from "@/lib/store";
import { scrollAtStory } from "@/lib/story";
import { surfaceIn } from "@/lib/textMoves";
import { sample, type Key } from "@/lib/track";

const landfall = at("landfall", 0);

/** What a visitor does to take the scroll back from the page. */
const takesOver = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** Said in the place of the options without JavaScript, where they cannot answer. */
const answer = landfallControl.answer(landfallControl.options[holdfastLight] ?? "", notation);

/** Scrolls the page to the tower as the visitor would: quickly over what is left at the rail, then the way itself. */
function sailToTower(smoother: ScrollSmoother): gsap.core.Tween | null {
  const from = smoother.scrollTop();
  const to = scrollAtStory(thresholds.tower);
  if (to <= from) return null;
  const leaves = (scrollAtStory(thresholds.aboard[1]) - from) / (to - from);
  const way: readonly Key[] = leaves > 0 ? [[0, 0], [shipPassage.aboard, leaves], [1, 1]] : [[0, 0], [1, 1]];
  const scroll = { y: from };
  let shown = Math.round(from);
  return gsap.to(scroll, {
    y: to,
    duration: shipPassage.seconds,
    ease: (share: number) => sample(way, share, "monotone"),
    onUpdate: () => {
      // Only where the window moves: ScrollSmoother takes a set that moves nothing as still to come and swallows the visitor's next scroll.
      const y = Math.round(scroll.y);
      if (y === shown) return;
      shown = y;
      smoother.scrollTop(y);
    },
  });
}

/**
 * Landfall's question (docs/ART_DIRECTION.md, Signature moments 6): which of the three lights on the horizon is
 * Holdfast. A fieldset of native radios, named by where each light stands; the rhythm that tells them apart is said
 * only to assistive technology, as each option's description. It answers from when the visitor stands at the ship's
 * rail. A wrong answer gets its line and may be changed; the right one is final and turns the ship
 * (store.interaction.shipTurn, over lib/beats.ts shipTurn); then she makes way, and the page scrolls itself to the tower
 * unless the visitor scrolls, touches or presses anything first or on the way. With reduced motion she only turns. Once
 * the story has turned her itself the question is over, until the story comes back before that; going back above
 * Landfall, or a jump into it, forgets the answer. Tab reaches the group from anywhere and takes the page to the rail
 * (lib/controlPlace.ts). It writes store.interaction and reads the story every frame through gsap.ticker, never React
 * state. Without JavaScript the answer stands in words where the options would be.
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
    let surfacing: gsap.core.Tween | null = null;
    let departure: gsap.core.Timeline | null = null;
    let passage: gsap.core.Tween | null = null;
    let sails = false;
    const place = controlPlace(options, "landfall", [thresholds.aboard[0], thresholds.landfallTurn[1]]);

    const stay = () => {
      sails = false;
      passage?.kill();
      passage = null;
      for (const type of takesOver) window.removeEventListener(type, stay);
    };

    const reset = () => {
      stay();
      departure?.kill();
      departure = null;
      chosen = null;
      interaction.shipTurn = 0;
      interaction.shipUnderWay = 0;
    };
    const forgetJump = onJumpInto("landfall", reset);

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
      const { flat } = motion().ease;
      sails = true;
      for (const type of takesOver) window.addEventListener(type, stay, { passive: true });
      departure = gsap
        .timeline()
        .to(interaction, { shipTurn: 1, duration: shipTurn.seconds, ease: flat })
        .to(interaction, { shipUnderWay: shipWaySeconds, duration: shipWaySeconds, ease: flat })
        .call(
          () => {
            const smoother = ScrollSmoother.get();
            if (sails && smoother) passage = sailToTower(smoother);
            if (passage) passage.eventCallback("onComplete", stay);
            else stay();
          },
          undefined,
          shipTurn.seconds + shipWay.gather,
        );
    };

    const tick = () => {
      const position = store.story.position;
      if (position < landfall && chosen !== null) reset();
      const answer = stateAt(position);
      interaction.landfall = answer;
      const right = answer === "right";
      // The right answer is final but not closed, and it keeps the keyboard focus while the visitor stands at the rail.
      const open = position >= thresholds.aboard[0] && answer !== "skipped";
      place.update(open, open && position < thresholds.aboard[1]);
      options.forEach((option, index) => {
        // Natively, so that the arrow keys, which choose as they move, pass them by.
        const disabled = right && index !== holdfastLight;
        if (option.disabled !== disabled) option.disabled = disabled;
        // Also undoes a choice the browser restored after a reload.
        if (option.checked !== (index === chosen)) option.checked = index === chosen;
      });
      const text = lineFor(answer);
      if (text !== shown) {
        shown = text;
        lineElement.textContent = text;
        surfacing?.progress(1);
        surfacing = text !== "" && store.motion === "full" ? surfaceIn(lineElement) : null;
      }
    };

    groupElement.addEventListener("change", onChange);
    gsap.ticker.add(tick);
    tick();
    return () => {
      gsap.ticker.remove(tick);
      stay();
      departure?.kill();
      surfacing?.kill();
      place.release();
      forgetJump();
      groupElement.removeEventListener("change", onChange);
    };
  });

  return (
    <fieldset ref={group} data-landfall-control="" data-text="flash" className="min-w-0">
      <legend className="type-body mb-4 max-w-measure">{landfallControl.question}</legend>
      {seaLights.map((light, index) => (
        <div key={light.rhythm} className="relative scriptless:hidden">
          <label className="type-ui group flex w-fit items-center gap-3 py-2.5 pr-2 has-enabled:not-has-aria-disabled:cursor-pointer">
            <input
              type="radio"
              name={id}
              value={index}
              aria-disabled="true"
              aria-describedby={`${id}-${index}`}
              className="size-5 shrink-0 appearance-none border border-current checked:bg-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current enabled:not-aria-disabled:cursor-pointer enabled:not-aria-disabled:group-hover:inset-ring-1 enabled:not-aria-disabled:group-active:translate-y-px wide:focus-visible:outline-light"
            />
            {landfallControl.options[index]}
          </label>
          <span id={`${id}-${index}`} className="sr-only">
            {landfallControl.rhythm(light.character)}
          </span>
        </div>
      ))}
      <p ref={line} role="status" className="type-reading mt-2 min-h-lh scriptless:hidden" />
      <p className="type-body hidden max-w-measure scriptless:block">{answer}</p>
    </fieldset>
  );
}
