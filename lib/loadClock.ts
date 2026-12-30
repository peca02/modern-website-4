/**
 * Tracks the real loading and publishes its state as attributes on <html>, so CSS variants and Playwright can wait for it:
 * - data-load: the finished phases, space-separated (e.g. [data-load~="frame"]);
 * - data-scene: "loading", "ready" (the scene drew its first frame) or "failed".
 * The preloader (components/Preloader.tsx) reads how far the loading has come and when it lets go, and publishes its own
 * part as data-preloader. Without JavaScript none of them is set, and there is no preloader.
 */

export const loadPhases = ["code", "context", "shaders", "frame", "fonts", "place"] as const;

export type LoadPhase = (typeof loadPhases)[number];
export type SceneState = "loading" | "ready" | "failed";

/**
 * Why the preloader may let go: everything stands; the scene failed, so there is nothing more to wait for; or nothing
 * has arrived for so long that the visitor gets the page as it is.
 */
export type ReleaseReason = "loaded" | "failed" | "stalled";

export type LoadSnapshot = {
  /** How far the loading has come, 0 to 1, in shares of the time a first visit takes. */
  progress: number;
  done: ReadonlySet<LoadPhase>;
  scene: SceneState;
  released: ReleaseReason | null;
};

/**
 * Each phase's share of a first visit's time, measured on the owner's computer: nearly all of it is the shaders. What is
 * left to 1 is the page's own code, which has arrived when the clock starts.
 */
const weights: Readonly<Record<LoadPhase, number>> = { code: 0.05, context: 0.02, shaders: 0.87, frame: 0.01, fonts: 0.01, place: 0.01 };
const atStart = 1 - loadPhases.reduce((sum, phase) => sum + weights[phase], 0);

/**
 * The preloader lets go when nothing has arrived for this long, counted only while the page is on screen and gets its
 * frames: the graphics driver can hold up the whole page for as long (20 s on the owner's computer), and that is no
 * stalled load. Up to 10 s passed between two programs there.
 */
export const stallSeconds = 20;
const watchMs = 500;

const scenePhases: readonly LoadPhase[] = ["code", "context", "shaders", "frame"];

const done = new Set<LoadPhase>();
const listeners = new Set<(snapshot: LoadSnapshot) => void>();
let scene: SceneState = "loading";
let released: ReleaseReason | null = null;
let started = false;
/** How much of the shaders' phase is done, 0 to 1. */
let shaders = 0;
/** Seconds since anything arrived. */
let quiet = 0;
let watch: number | null = null;
/** Takes a scene that is ready only after the page has opened without it (coverLateScene). */
let cover: ((show: () => void) => void) | null = null;

function snapshot(): LoadSnapshot {
  const partly = done.has("shaders") ? 0 : weights.shaders * shaders;
  const progress = done.size === loadPhases.length ? 1 : loadPhases.reduce((sum, phase) => sum + (done.has(phase) ? weights[phase] : 0), atStart + partly);
  return { progress, done, scene, released };
}

function publish(): void {
  const html = document.documentElement;
  html.dataset.load = loadPhases.filter((phase) => done.has(phase)).join(" ");
  html.dataset.scene = scene;
  const current = snapshot();
  for (const listener of listeners) listener(current);
}

/** Something has arrived: the page lets go if it was the last thing waited for. */
function arrived(): void {
  quiet = 0;
  // A page that opens in the middle of the story is not shown before it stands there, not even without the scene.
  if (scene === "failed" && done.has("place")) released ??= "failed";
  if (done.size === loadPhases.length) released ??= "loaded";
  if (released && watch !== null) {
    window.clearInterval(watch);
    watch = null;
  }
  publish();
}

/**
 * Starts the clock once, on the client. `opened`: the page has already let go, because its code came too late (the
 * fallback in app/layout.tsx).
 */
export function startLoadClock(opened: boolean): void {
  if (started) return;
  started = true;
  if (opened) released = "stalled";
  else {
    // Counted in ticks: a page whose thread or frames were held up, or that lay in the background, has not stalled for it.
    let framed = true;
    watch = window.setInterval(() => {
      if (document.visibilityState === "hidden" || !framed) return;
      framed = false;
      window.requestAnimationFrame(() => {
        framed = true;
      });
      quiet += watchMs / 1000;
      if (quiet < stallSeconds) return;
      released ??= "stalled";
      arrived();
    }, watchMs);
  }
  publish();
  void document.fonts.ready.then(() => markLoaded("fonts"));
}

export function markLoaded(phase: LoadPhase): void {
  if (done.has(phase) || (scene === "failed" && scenePhases.includes(phase))) return;
  done.add(phase);
  if (scene === "loading" && scenePhases.every((p) => done.has(p))) {
    if (released && cover) {
      cover(() => {
        if (scene === "loading") scene = "ready";
        publish();
      });
    } else scene = "ready";
  }
  arrived();
}

/** How much of the shaders' work is done, 0 to 1, while it goes on (scene/Readiness.tsx). */
export function markShaders(share: number): void {
  if (share <= shaders || scene === "failed") return;
  shaders = Math.min(share, 1);
  arrived();
}

/** No WebGL, a failed shader or a lost context: the fallback takes over and the preloader lets go. */
export function markSceneFailed(): void {
  scene = "failed";
  arrived();
}

/**
 * Takes over the showing of a scene that is ready only once the page stands open without it: `handler` is given what
 * shows it, so it can be done under the fog (components/Preloader.tsx).
 */
export function coverLateScene(handler: (show: () => void) => void): () => void {
  cover = handler;
  return () => {
    cover = null;
  };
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
