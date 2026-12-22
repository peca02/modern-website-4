"use client";

import { useEffect, useState } from "react";
import { perfFrames, perfPlaces, perfRuns } from "@/lib/perf";
import { store } from "@/lib/store";
import { scrollAtStory } from "@/lib/story";

type Measured = { fps: number; slow: number; longest: number; cpu: number; gpu: number };

const storageKey = "holdfast-perf";

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const mean = (values: readonly number[]) => (values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : Number.NaN);
const digits = (value: number, places = 1) => (Number.isFinite(value) ? value.toFixed(places) : "n/a");

/**
 * Frame times over some seconds, calling `move` with the elapsed share before each frame: the rate, the time nineteen
 * frames in twenty stay under, the longest frame, and the scene's mean time on the CPU and the GPU.
 */
async function measure(seconds: number, move?: (share: number) => void): Promise<Measured> {
  const frames: number[] = [];
  perfFrames.cpuMs = [];
  perfFrames.gpuMs = [];
  const start = await nextFrame();
  let last = start;
  while (last - start < seconds * 1000) {
    move?.((last - start) / (seconds * 1000));
    const now = await nextFrame();
    frames.push(now - last);
    last = now;
  }
  const sorted = frames.toSorted((a, b) => a - b);
  return {
    fps: 1000 / mean(frames),
    slow: sorted[Math.floor(sorted.length * 0.95)] ?? Number.NaN,
    longest: sorted.at(-1) ?? Number.NaN,
    cpu: mean(perfFrames.cpuMs),
    gpu: mean(perfFrames.gpuMs),
  };
}

/** Waits until the scene is drawn; false when it failed. */
async function sceneReady(): Promise<boolean> {
  const { dataset } = document.documentElement;
  while (dataset.scene !== "ready" || !dataset.load?.includes("fonts")) {
    if (dataset.scene === "failed") return false;
    await nextFrame();
  }
  return true;
}

async function goTo(story: number): Promise<number> {
  const top = scrollAtStory(story);
  window.scrollTo(0, top);
  let still = 0;
  while (still < 30) {
    await nextFrame();
    still = Math.abs(store.story.position - story) < 0.003 ? still + 1 : 0;
  }
  return top;
}

const column = (text: string, width: number) => text.padStart(width);

function row(values: Measured): string {
  return `${column(digits(values.fps), 6)}${column(digits(values.slow), 7)}${column(digits(values.longest, 0), 7)}${column(digits(values.gpu), 7)}${column(digits(values.cpu), 7)}`;
}

/** One configuration at every place: standing still, then scrolling back and forth over half a screen. */
async function measureRun(name: string): Promise<string[]> {
  const lines = [name];
  if (!(await sceneReady())) return [...lines, "  the scene failed"];
  let hidden = false;
  const watchTab = () => {
    hidden ||= document.hidden;
  };
  document.addEventListener("visibilitychange", watchTab);
  for (const place of perfPlaces) {
    hidden = document.hidden;
    const top = await goTo(place.story);
    const still = await measure(2);
    const moving = await measure(3, (share) => window.scrollTo(0, top + (1 - Math.abs(2 * share - 1)) * 0.5 * window.innerHeight));
    lines.push(`  ${place.name.padEnd(12)}${row(still)}  |${row(moving)}${hidden ? "  (the tab was hidden)" : ""}`);
  }
  document.removeEventListener("visibilitychange", watchTab);
  return lines;
}

function header(): string[] {
  const names = ["fps", "slow", "max", "GPU", "CPU"].map((name, i) => column(name, i === 0 ? 6 : 7)).join("");
  return [
    `${perfFrames.gpu}`,
    `window ${window.innerWidth} x ${window.innerHeight}, device pixel ratio ${window.devicePixelRatio}`,
    "",
    `  ${"".padEnd(12)}${"standing still".padStart(names.length)}  |${"scrolling".padStart(names.length)}`,
    `  ${"".padEnd(12)}${names}  |${names}`,
  ];
}

/** Opens a step of ?perf=run: each is a page load of its own, since the chain is chosen when the scene mounts. */
function openStep(step: number, run: string): void {
  window.location.replace(`${window.location.pathname}?perf=run&step=${step}&${run}`);
}

/**
 * The measurement build's readout (temporary, phase 6b, step 6). With ?perf: the frame rate, the frame time, the time
 * nineteen frames in twenty stay under and the scene's time on the GPU and the CPU, averaged over a second, with the
 * drawing size and the switches. With ?perf=run: goes through lib/perf.ts perfRuns by itself, one page load each, and
 * then lists every result.
 */
export function PerfReadout() {
  const [line, setLine] = useState("measuring");
  const [results, setResults] = useState<string | null>(null);

  useEffect(() => {
    perfFrames.shown = true;
    const params = new URLSearchParams(window.location.search);
    let stopped = false;

    const watch = async () => {
      while (!stopped) {
        const values = await measure(1);
        if (stopped) return;
        const { width, height, dpr, chain } = perfFrames;
        setLine(
          `${digits(values.fps, 0)} fps, frame ${digits(1000 / values.fps)} ms, slow ${digits(values.slow)} ms, GPU ${digits(values.gpu)} ms, CPU ${digits(values.cpu)} ms, ` +
            `${width} x ${height}, DPR ${digits(dpr, 2)}, ${store.tier}, chain ${chain ? "on" : "off"}`,
        );
      }
    };

    const run = async () => {
      const runs = perfRuns(window.devicePixelRatio);
      const step = Number.parseInt(params.get("step") ?? "", 10);
      const name = runs[step];
      if (name === undefined) {
        openStep(0, runs[0] ?? "");
        return;
      }
      if (step === 0) window.sessionStorage.removeItem(storageKey);
      setLine(`run ${step + 1} of ${runs.length}: ${name}`);
      const measured = await measureRun(name);
      if (stopped) return;
      const text = [window.sessionStorage.getItem(storageKey) ?? header().join("\n"), ...measured].join("\n");
      window.sessionStorage.setItem(storageKey, text);
      const next = runs[step + 1];
      if (next === undefined) setResults(text);
      else openStep(step + 1, next);
    };

    void (params.get("perf") === "run" ? run() : watch());
    return () => {
      stopped = true;
      perfFrames.shown = false;
    };
  }, []);

  if (results !== null) {
    return (
      <div className="fixed inset-4 z-10 overflow-auto bg-page p-4">
        <button type="button" className="type-ui cursor-pointer border border-current px-3 py-2" onClick={() => void navigator.clipboard.writeText(results)}>
          Copy results
        </button>
        <pre className="mt-4">{results}</pre>
      </div>
    );
  }
  return (
    <p aria-hidden="true" data-perf="" className="type-ui pointer-events-none fixed top-4 right-4 z-10 max-w-measure bg-page p-2 text-right tabular-nums">
      {line}
    </p>
  );
}
