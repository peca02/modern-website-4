"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { lines, log, perf } from "@/lib/perf";
import { store } from "@/lib/store";

const never = () => () => {};

/** A frame that took longer than this many milliseconds is logged. */
const long = 45;

/** Temporary (lib/perf.ts): logs the long frames of a first visit and offers the log to copy. */
export function PerfLog() {
  const on = useSyncExternalStore(never, () => perf.fresh, () => false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!on) return;
    log(`${window.innerWidth} x ${window.innerHeight}, dpr ${window.devicePixelRatio}, tier ${store.tier}, ${navigator.userAgent}`);
    let last = performance.now();
    let cover: string | null = null;
    let id = 0;
    const tick = () => {
      const now = performance.now();
      if (now - last > long) log(`frame of ${Math.round(now - last)} ms at ${store.story.position.toFixed(2)}${document.hidden ? " (hidden)" : ""}`);
      last = now;
      if (store.parts.cover !== cover) {
        cover = store.parts.cover;
        log(cover === null ? `uncovered at ${store.story.position.toFixed(2)}` : `covered (${cover}) at ${store.story.position.toFixed(2)}`);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [on]);

  if (!on) return null;
  return (
    <button
      type="button"
      data-perf-log=""
      className="type-ui fixed top-margin left-1/2 z-50 -translate-x-1/2 cursor-pointer border border-current bg-page px-3 py-1 text-chart-ink night:text-lamp"
      onClick={() => {
        void navigator.clipboard.writeText(lines.join("\n")).then(() => setCopied(true));
      }}
    >
      {copied ? "Copied" : "Copy the log"}
    </button>
  );
}
