import { gsap } from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, ScrollSmoother, SplitText, CustomEase, useGSAP);

export { gsap, ScrollSmoother, ScrollTrigger, SplitText, useGSAP };

/**
 * The motion language (docs/ART_DIRECTION.md, Motion language). The values live in app/globals.css
 * (@theme static) and are read once on the client, so CSS transitions and GSAP share one source.
 */
export type CurveName = "set" | "lift" | "flash" | "flat";
export type DurationName = "beat" | "set" | "tide";

export type Motion = {
  /** GSAP ease names: set (arrivals), lift (rising, leaving), flash (light), flat (scroll-linked). */
  readonly ease: Readonly<Record<CurveName, string>>;
  /** Seconds. */
  readonly duration: Readonly<Record<DurationName, number>>;
};

const curveNames = ["set", "lift", "flash"] as const;
const durationNames = ["beat", "set", "tide"] as const;

let resolved: Motion | null = null;

function readCurve(style: CSSStyleDeclaration, name: (typeof curveNames)[number]): string {
  const value = style.getPropertyValue(`--ease-${name}`);
  const points = value.match(/cubic-bezier\(([^)]+)\)/)?.[1];
  if (!points) throw new Error(`app/globals.css: --ease-${name} is not a cubic-bezier()`);
  CustomEase.create(name, points.replace(/\s+/g, ""));
  return name;
}

function readDuration(style: CSSStyleDeclaration, name: (typeof durationNames)[number]): number {
  const value = style.getPropertyValue(`--transition-duration-${name}`).trim();
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) throw new Error(`app/globals.css: --transition-duration-${name} is missing`);
  return value.endsWith("ms") ? amount / 1000 : amount;
}

/** Client only: call from an effect or a GSAP hook. */
export function motion(): Motion {
  if (resolved) return resolved;
  const style = getComputedStyle(document.documentElement);
  resolved = {
    ease: {
      set: readCurve(style, "set"),
      lift: readCurve(style, "lift"),
      flash: readCurve(style, "flash"),
      flat: "none",
    },
    duration: {
      beat: readDuration(style, "beat"),
      set: readDuration(style, "set"),
      tide: readDuration(style, "tide"),
    },
  };
  return resolved;
}
