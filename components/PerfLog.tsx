"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { subscribeLoad } from "@/lib/loadClock";
import { lines, log, perf } from "@/lib/perf";
import { store } from "@/lib/store";

const never = () => () => {};

/** Temporary (lib/perf.ts): tells when a first visit opened, and offers its log to copy. */
export function PerfLog() {
  const on = useSyncExternalStore(never, () => perf.fresh, () => false);
  const [opened, setOpened] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!on) return;
    log(`${window.innerWidth} x ${window.innerHeight}, dpr ${window.devicePixelRatio}, tier ${store.tier}, ${navigator.userAgent}`);
    let last = performance.now();
    let id = 0;
    const tick = () => {
      const now = performance.now();
      if (now - last > 45) log(`frame of ${Math.round(now - last)} ms at ${store.story.position.toFixed(2)}${document.hidden ? " (hidden)" : ""}`);
      last = now;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    let done = false;
    const unsubscribe = subscribeLoad(({ scene }) => {
      if (done || scene !== "ready") return;
      done = true;
      log("everything ready");
    });
    // The button comes only once the opening has played, so it stands in nobody's way.
    const observer = new MutationObserver(() => {
      const { preloader } = document.documentElement.dataset;
      log(`preloader ${preloader}`);
      if (preloader === "released") setOpened((performance.now() / 1000).toFixed(1));
    });
    observer.observe(document.documentElement, { attributeFilter: ["data-preloader"] });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(id);
      unsubscribe();
    };
  }, [on]);

  if (!on || opened === null) return null;
  return (
    <button
      type="button"
      data-perf-log=""
      className="type-ui fixed bottom-margin left-1/2 z-50 -translate-x-1/2 cursor-pointer border border-current bg-page px-3 py-1 text-chart-ink night:text-lamp"
      onClick={() => {
        void navigator.clipboard.writeText(lines.join("\n")).then(() => setCopied(true));
      }}
    >
      {`Open after ${opened} s. ${copied ? "Copied" : "Copy the log"}`}
    </button>
  );
}
