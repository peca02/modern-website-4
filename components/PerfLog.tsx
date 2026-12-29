"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { lines, log, perf } from "@/lib/perf";
import { store } from "@/lib/store";

const never = () => () => {};

/** Temporary (lib/perf.ts): once the page stands open it says so and offers the log, which goes on while the page is used. */
export function PerfLog({ build }: Readonly<{ build: string }>) {
  const on = useSyncExternalStore(never, () => perf.fresh, () => false);
  const [opened, setOpened] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!on) return;
    log(`${build}: ${window.innerWidth} x ${window.innerHeight}, dpr ${window.devicePixelRatio}, ${navigator.userAgent}`);
    const { dataset } = document.documentElement;
    let last = performance.now();
    let hidden = document.hidden;
    let open = false;
    let tier = "";
    let id = 0;
    let state = "";
    let count = "";
    const tick = () => {
      const now = performance.now();
      if (now - last > 45) log(`frame of ${Math.round(now - last)} ms at ${store.story.position.toFixed(2)}, ${state}, ${count}${hidden ? " (hidden)" : ""}`);
      last = now;
      count = document.querySelector("[data-loading]")?.textContent ?? "";
      if (dataset.preloader && dataset.preloader !== state) {
        state = dataset.preloader;
        log(`${state}, ${count}`);
      }
      hidden = document.hidden;
      if (dataset.tier && dataset.tier !== tier) {
        tier = dataset.tier;
        log(`tier ${tier}`);
      }
      if (!open && dataset.scene === "ready" && dataset.preloader === "released") {
        open = true;
        log("page open");
        setOpened((now / 1000).toFixed(1));
      }
      id = requestAnimationFrame(tick);
    };
    const onHide = () => {
      if (document.hidden) hidden = true;
    };
    id = requestAnimationFrame(tick);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [on, build]);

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
      {`${build}: open after ${opened} s. ${copied ? "Copied" : "Copy the log"}`}
    </button>
  );
}
