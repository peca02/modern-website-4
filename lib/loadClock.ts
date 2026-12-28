/**
 * Tracks the real loading phases and publishes them as attributes on <html>, so the preloader, CSS
 * variants and Playwright can wait for a state:
 * - data-load: the finished phases, space-separated (e.g. [data-load~="frame"]);
 * - data-scene: "loading", "ready" (the scene drew its first frame) or "failed";
 * - data-parts: "loading" or "ready" (every part of the scene can be drawn, also those the page's place does not need yet);
 * - data-preloader: "held" or "released" (all phases done, the scene failed, or the timeout).
 * Without JavaScript none of them is set, and there is no preloader.
 */

export const loadPhases = ["code", "context", "shaders", "frame", "fonts"] as const;

export type LoadPhase = (typeof loadPhases)[number];
export type SceneState = "loading" | "ready" | "failed";
export type ReleaseReason = "loaded" | "failed" | "timeout";

export type LoadSnapshot = {
  /** Finished phases out of all phases, 0 to 1. */
  progress: number;
  done: ReadonlySet<LoadPhase>;
  scene: SceneState;
  released: ReleaseReason | null;
};

/** After this the preloader releases itself, even if the scene is still loading. */
export const releaseTimeoutMs = 12000;

const scenePhases: readonly LoadPhase[] = ["code", "context", "shaders", "frame"];

const done = new Set<LoadPhase>();
const listeners = new Set<(snapshot: LoadSnapshot) => void>();
let scene: SceneState = "loading";
let parts: "loading" | "ready" = "loading";
let released: ReleaseReason | null = null;
let started = false;

function snapshot(): LoadSnapshot {
  return { progress: done.size / loadPhases.length, done, scene, released };
}

function publish(): void {
  const html = document.documentElement;
  html.dataset.load = loadPhases.filter((phase) => done.has(phase)).join(" ");
  html.dataset.scene = scene;
  html.dataset.parts = parts;
  html.dataset.preloader = released ? "released" : "held";
  const current = snapshot();
  for (const listener of listeners) listener(current);
}

function release(reason: ReleaseReason): void {
  if (released) return;
  released = reason;
  publish();
}

/** Starts the clock once, on the client. */
export function startLoadClock(): void {
  if (started) return;
  started = true;
  publish();
  window.setTimeout(() => release("timeout"), releaseTimeoutMs);
  void document.fonts.ready.then(() => markLoaded("fonts"));
}

export function markLoaded(phase: LoadPhase): void {
  if (done.has(phase) || (scene === "failed" && phase !== "fonts")) return;
  done.add(phase);
  if (scenePhases.every((p) => done.has(p))) scene = "ready";
  if (done.size === loadPhases.length) released ??= "loaded";
  publish();
}

/** Every part of the scene has its programs and has been drawn once (scene/Readiness.tsx). */
export function markPartsReady(): void {
  parts = "ready";
  publish();
}

/** No WebGL, a failed shader or a lost context: the fallback takes over and the preloader lets go. */
export function markSceneFailed(): void {
  scene = "failed";
  released ??= "failed";
  publish();
}

export function loadSnapshot(): LoadSnapshot {
  return snapshot();
}

export function subscribeLoad(listener: (snapshot: LoadSnapshot) => void): () => void {
  listeners.add(listener);
  listener(snapshot());
  return () => {
    listeners.delete(listener);
  };
}
