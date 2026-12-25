"use client";

import { useRef, type ReactNode } from "react";
import type { FixedElement } from "@/lib/beats";
import { gsap, useGSAP } from "@/lib/gsap";
import { takesLamp } from "@/lib/ground";

/**
 * Gives a fixed element of the header the colour that reads over what stands behind it in the live scene, chart-ink or
 * lamp (lib/ground.ts), as the story moves; without the scene it keeps the page's own text colour. Written on
 * gsap.ticker, never React state.
 */
export function Ground({ of, className = "", children }: Readonly<{ of: FixedElement; className?: string; children: ReactNode }>) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const element = root.current;
    if (!element) return;
    const tick = () => {
      const dark = takesLamp(of);
      if (dark !== element.hasAttribute("data-dark")) element.toggleAttribute("data-dark", dark);
    };
    gsap.ticker.add(tick);
    tick();
    return () => gsap.ticker.remove(tick);
  });

  return (
    <div ref={root} className={`transition-colors duration-beat scene-live:text-chart-ink scene-live:data-dark:text-lamp ${className}`}>
      {children}
    </div>
  );
}
