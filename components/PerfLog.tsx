"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { subscribeLoad } from "@/lib/loadClock";
import { log, modes, nextVisit, perf, wholeLog } from "@/lib/perf";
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
      if (preloader !== "released") return;
      const after = (performance.now() / 1000).toFixed(1);
      window.setTimeout(() => {
        if (nextVisit()) setOpened(after);
      }, 600);
    });
    observer.observe(document.documentElement, { attributeFilter: ["data-preloader"] });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(id);
      unsubscribe();
    };
  }, [on]);

  if (!on) return null;
  if (opened === null) {
    if (!perf.testing) return null;
    return (
      <p className="type-ui pointer-events-none fixed bottom-margin left-1/2 z-50 -translate-x-1/2 text-chart-ink">
        Test {perf.visit + 1} / {modes.length}
      </p>
    );
  }
  return (
    <button
      type="button"
      data-perf-log=""
      className="type-ui fixed bottom-margin left-1/2 z-50 -translate-x-1/2 cursor-pointer border border-current bg-page px-3 py-1 text-chart-ink night:text-lamp"
      onClick={() => {
        void navigator.clipboard.writeText(wholeLog()).then(() => setCopied(true));
      }}
    >
      {`${perf.testing ? "Test done" : `Open after ${opened} s`}. ${copied ? "Copied" : "Copy the log"}`}
    </button>
  );
}
