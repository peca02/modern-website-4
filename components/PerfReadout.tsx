"use client";

import { useEffect, useState } from "react";
import { perf, perfPlaces, perfSteps } from "@/lib/perf";
import { store } from "@/lib/store";
import { scrollAtStory } from "@/lib/story";

type StepResult = {
  name: string;
  tier: string;
  marks: [string, number][];
  programs: { name: string; vertex: number; fragment: number; asked: number; ready: number | null; blocked: number }[];
  draws: [string, number][];
  building: number;
  longTasks: [number, number][];
  scripts: [name: string, start: number, end: number, kilobytes: number, sent: number][];
  document: [response: number, painted: number];
};

const storageKey = "holdfast-perf-load";

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const digits = (value: number | null | undefined, places = 0) => (typeof value === "number" && Number.isFinite(value) ? value.toFixed(places) : "-");
const column = (text: string, width: number) => text.padStart(width);

/** Waits until the scene is drawn and every program is linked; false when it failed. */
async function loaded(): Promise<boolean> {
  const { dataset } = document.documentElement;
  const drawn = () => ["frame 1 drawn", "frame 2 drawn"].every((frame) => perf.marks.some(([name]) => name === frame));
  while (dataset.scene !== "ready" || !dataset.load?.includes("fonts") || !drawn() || perf.programs.some(({ ready }) => Number.isNaN(ready))) {
    if (dataset.scene === "failed") return false;
    await nextFrame();
  }
  return true;
}

/** A tab in the background runs slower, so a step in which it was hidden counts for nothing and starts again. */
async function startAgainWhenHidden(setLine: (line: string) => void): Promise<void> {
  if (!perf.hidden) return;
  setLine("The tab was hidden, so this part starts again as soon as it is visible.");
  while (document.hidden) await pause(200);
  window.location.reload();
  await new Promise(() => {});
}

function result(): StepResult {
  const resources = performance.getEntriesByType("resource").filter((entry) => entry instanceof PerformanceResourceTiming);
  const [navigation] = performance.getEntriesByType("navigation");
  return {
    name: perfSteps[perf.step]?.name ?? "?",
    tier: store.tier,
    marks: perf.marks,
    programs: perf.programs.map(({ name, vertex, fragment, asked, ready, blocked }) => ({
      name,
      vertex: vertex.length,
      fragment: fragment.length,
      asked,
      ready: Number.isFinite(ready) ? ready : null,
      blocked,
    })),
    draws: perf.draws,
    building: perf.building,
    longTasks: perf.longTasks.filter(([, length]) => length >= 80),
    scripts: resources
      .filter(({ name }) => name.includes(".js"))
      .map((entry) => [entry.name.split("/").at(-1)?.split("?")[0] ?? "?", entry.startTime, entry.responseEnd, entry.decodedBodySize / 1024, entry.transferSize / 1024]),
    document: [
      navigation instanceof PerformanceNavigationTiming ? navigation.responseEnd : Number.NaN,
      performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? Number.NaN,
    ],
  };
}

function partsTable(steps: readonly StepResult[]): string[] {
  const row = (name: string, value: (step: StepResult) => number | undefined) => `${name.padEnd(24)}${steps.map((step) => column(digits(value(step)), 8)).join("")}`;
  const at = (step: StepResult, name: string) => step.marks.find(([mark]) => mark === name)?.[1];
  const names = new Set(steps.flatMap((step) => step.marks.map(([name]) => name)));
  const span = (step: StepResult) => Math.max(...step.programs.map(({ ready }) => ready ?? Number.NaN)) - Math.min(...step.programs.map(({ asked }) => asked));
  return [
    `${"ms since the visit began".padEnd(24)}${steps.map(({ name }) => column(name, 8)).join("")}`,
    row("page answered", (step) => step.document[0]),
    row("first paint", (step) => step.document[1]),
    ...[...names].map((name) => row(name, (step) => at(step, name))),
    "",
    row("programs: first to last", span),
    row("page stood for programs", (step) => step.building),
  ];
}

function programsTable(steps: readonly StepResult[]): string[] {
  const starts = steps.map((step) => Math.min(...step.programs.map(({ asked }) => asked)));
  return [
    `${"program (ready after ms)".padEnd(32)}${column("vs", 5)}${column("fs", 5)}${steps.map(({ name }) => column(name, 8)).join("")}${column("stood", 7)}`,
    ...(steps[0]?.programs ?? []).map((program, index) => {
      const ready = steps.map((step, i) => {
        const at = step.programs[index]?.ready;
        return column(digits(typeof at === "number" ? at - (starts[i] ?? 0) : null), 8);
      });
      return (
        `${`${index} ${program.name}`.slice(0, 31).padEnd(32)}${column(digits(program.vertex / 1024), 5)}${column(digits(program.fragment / 1024), 5)}${ready.join("")}${column(digits(program.blocked), 7)}`
      );
    }),
  ];
}

function drawsTable(steps: readonly StepResult[]): string[] {
  const total = (step: StepResult) => step.draws.reduce((sum, [, ms]) => sum + ms, 0);
  return [
    `${"first draw of a part (ms)".padEnd(32)}${steps.map(({ name }) => column(name, 8)).join("")}`,
    ...(steps[0]?.draws ?? []).map(([name], index) => `${`${index} ${name}`.slice(0, 31).padEnd(32)}${steps.map((step) => column(digits(step.draws[index]?.[1]), 8)).join("")}`),
    `${"together".padEnd(32)}${steps.map((step) => column(digits(total(step)), 8)).join("")}`,
  ];
}

/** Frame times over some seconds, calling `move` with the elapsed share before each frame. */
async function measure(seconds: number, move?: (share: number) => void): Promise<string> {
  const frames: number[] = [];
  perf.gpuMs = [];
  perf.timing = true;
  const start = await nextFrame();
  let last = start;
  while (last - start < seconds * 1000) {
    move?.((last - start) / (seconds * 1000));
    const now = await nextFrame();
    frames.push(now - last);
    last = now;
  }
  perf.timing = false;
  const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const sorted = frames.toSorted((a, b) => a - b);
  return `${column(digits(1000 / mean(frames)), 6)}${column(digits(sorted[Math.floor(sorted.length * 0.95)], 1), 7)}${column(digits(sorted.at(-1)), 6)}${column(digits(mean(perf.gpuMs), 1), 7)}`;
}

/** At every place: standing still, then scrolling back and forth over half a screen. */
async function framesTable(progress: (text: string) => void): Promise<string[]> {
  const head = `${column("fps", 6)}${column("slow", 7)}${column("max", 6)}${column("GPU", 7)}`;
  const lines = [`${"frames (ms)".padEnd(16)}${"standing still".padStart(head.length)}  |${"scrolling".padStart(head.length)}`, `${"".padEnd(16)}${head}  |${head}`];
  for (const { name, story } of perfPlaces) {
    progress(name);
    const top = scrollAtStory(story);
    window.scrollTo(0, top);
    let still = 0;
    while (still < 30) {
      await nextFrame();
      still = Math.abs(store.story.position - story) < 0.003 ? still + 1 : 0;
    }
    const standing = await measure(2);
    const moving = await measure(3, (share) => window.scrollTo(0, top + (1 - Math.abs(2 * share - 1)) * 0.5 * window.innerHeight));
    lines.push(`${name.padEnd(16)}${standing}  |${moving}`);
  }
  return lines;
}

function report(steps: readonly StepResult[], frames: readonly string[]): string {
  const lines = [
    perf.gpu,
    `window ${window.innerWidth} x ${window.innerHeight}, device pixel ratio ${window.devicePixelRatio}, ${navigator.hardwareConcurrency} cores, ${navigator.deviceMemory ?? "?"} GB`,
    `tier ${steps.map(({ tier }) => tier).join(" ")}, now ${store.tier}, programs compile in parallel: ${perf.parallel ? "yes" : "no"}`,
    navigator.userAgent,
    "",
    ...partsTable(steps),
    "",
    ...frames,
    "",
    ...drawsTable(steps),
    "",
    ...programsTable(steps),
    "",
    "long tasks (start+length, ms)",
    ...steps.map((step) => `${step.name.padEnd(8)}${step.longTasks.map(([start, length]) => `${digits(start)}+${digits(length)}`).join(" ")}`),
    "",
    "scripts of the first part: start, end, KB unpacked, KB sent",
    ...(steps[0]?.scripts ?? []).map(([name, start, end, size, sent]) => `${name.padEnd(32)}${[start, end, size, sent].map((value) => column(digits(value), 7)).join("")}`),
  ];
  return lines.join("\n");
}

/** Temporary (lib/perf.ts): goes through perfSteps, one page load each, and then lists every result. */
export function PerfReadout() {
  const [line, setLine] = useState("");
  const [results, setResults] = useState<string | null>(null);

  useEffect(() => {
    const run = async () => {
      const step = perfSteps[perf.step];
      if (!step) return;
      const title = `Measuring: part ${perf.step + 1} of ${perfSteps.length}. Please leave this tab visible.`;
      setLine(title);
      const drawn = await loaded();
      await startAgainWhenHidden(setLine);
      if (!drawn) {
        setResults(`The scene failed in part ${step.name}.\n${perf.gpu}`);
        return;
      }
      const kept: StepResult[] = perf.step === 0 ? [] : JSON.parse(window.sessionStorage.getItem(storageKey) ?? "[]");
      const steps = [...kept, result()];
      if (step.frames) {
        await pause(1500);
        const frames = await framesTable((place) => setLine(`${title} ${place}.`));
        await startAgainWhenHidden(setLine);
        setResults(report(steps, frames));
        return;
      }
      window.sessionStorage.setItem(storageKey, JSON.stringify(steps));
      await pause(1500);
      window.location.replace(`${window.location.pathname}?perf=run&step=${perf.step + 1}`);
    };
    void run();
  }, []);

  if (results !== null) {
    return (
      <div data-perf="done" className="fixed inset-4 z-50 overflow-auto bg-page p-4">
        <button type="button" className="type-ui cursor-pointer border border-current px-3 py-2" onClick={() => void navigator.clipboard.writeText(results)}>
          Copy results
        </button>
        <pre className="mt-4">{results}</pre>
      </div>
    );
  }
  return <p className="type-ui pointer-events-none fixed inset-x-0 top-0 z-50 bg-page p-4 text-center">{line}</p>;
}
