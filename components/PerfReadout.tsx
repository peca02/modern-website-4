"use client";

import { useEffect, useState } from "react";
import { linkAlone, linkBehind, perf, perfSteps, type AloneResult, type BehindResult } from "@/lib/perf";
import { store } from "@/lib/store";

type StepResult = {
  name: string;
  tier: string;
  marks: [string, number][];
  programs: { name: string; vertex: number; fragment: number; asked: number; ready: number | null; blocked: number }[];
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
  while (dataset.parts !== "ready" || !dataset.load?.includes("fonts") || !drawn() || perf.programs.some(({ ready }) => Number.isNaN(ready))) {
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

function programsTable(steps: readonly StepResult[], alone: readonly AloneResult[]): string[] {
  const starts = steps.map((step) => Math.min(...step.programs.map(({ asked }) => asked)));
  return [
    `${"program (ready after ms)".padEnd(32)}${column("vs", 5)}${column("fs", 5)}${steps.map(({ name }) => column(name, 8)).join("")}${column("alone", 8)}${column("use", 6)}${column("stood", 7)}`,
    ...(steps[0]?.programs ?? []).map((program, index) => {
      const ready = steps.map((step, i) => {
        const at = step.programs[index]?.ready;
        return column(digits(typeof at === "number" ? at - (starts[i] ?? 0) : null), 8);
      });
      const single = alone[index];
      return (
        `${`${index} ${program.name}`.slice(0, 31).padEnd(32)}${column(digits(program.vertex / 1024), 5)}${column(digits(program.fragment / 1024), 5)}${ready.join("")}` +
        `${column(single?.failed ? "failed" : digits(single?.link), 8)}${column(digits(single?.use), 6)}${column(digits(program.blocked), 7)}`
      );
    }),
    `${"alone, together".padEnd(42 + 8 * steps.length)}${column(digits(alone.reduce((sum, { link }) => sum + link, 0)), 8)}${column(digits(alone.reduce((sum, { use }) => sum + (use || 0), 0)), 6)}`,
  ];
}

/** The scripts downloaded anew, one after another, as a first visitor's browser would. */
async function downloads(step: StepResult | undefined): Promise<string[]> {
  const lines = ["scripts: start, end, KB unpacked, KB sent (first step), then a download of its own in ms"];
  const base = [...document.scripts].map(({ src }) => src).find((src) => src.includes("/_next/static/chunks/"));
  for (const [name, start, end, size, sent] of step?.scripts ?? []) {
    let took = Number.NaN;
    if (base) {
      const from = performance.now();
      const response = await fetch(new URL(name, base), { cache: "no-store" });
      await response.arrayBuffer();
      took = performance.now() - from;
    }
    lines.push(`${name.padEnd(32)}${column(digits(start), 7)}${column(digits(end), 7)}${column(digits(size), 7)}${column(digits(sent), 7)}${column(digits(took), 7)}`);
  }
  return lines;
}

async function report(steps: readonly StepResult[], alone: readonly AloneResult[], behind: BehindResult | null): Promise<string> {
  const lines = [
    perf.gpu,
    `window ${window.innerWidth} x ${window.innerHeight}, device pixel ratio ${window.devicePixelRatio}, ${navigator.hardwareConcurrency} cores, ${navigator.deviceMemory ?? "?"} GB`,
    `tier ${steps.map(({ tier }) => tier).join(" ")}, programs compile in parallel: ${perf.parallel ? "yes" : "no"}`,
    navigator.userAgent,
    "",
    ...partsTable(steps),
    "",
    ...programsTable(steps, alone),
    "",
    behind
      ? `all programs behind the running scene: ${digits(behind.seconds, 1)} s, ${behind.frames} frames, longest ${digits(behind.longest)} ms, over 50 ms: ${behind.over50}, asking for them ${digits(behind.asking)} ms`
      : "all programs behind the running scene: not measured",
    "",
    "long tasks (start+length, ms)",
    ...steps.map((step) => `${step.name.padEnd(8)}${step.longTasks.map(([start, length]) => `${digits(start)}+${digits(length)}`).join(" ")}`),
    "",
    ...(await downloads(steps[0])),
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
      let alone: AloneResult[] = [];
      let behind: BehindResult | null = null;
      if (step.alone) {
        perf.rest?.(true);
        alone = await linkAlone((text) => setLine(`${title} ${text}`));
        perf.rest?.(false);
        await pause(1500);
        setLine(`${title} The last part.`);
        behind = await linkBehind();
        await startAgainWhenHidden(setLine);
        perf.rest?.(true);
        const text = await report(steps, alone, behind);
        perf.rest?.(false);
        setResults(text);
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
