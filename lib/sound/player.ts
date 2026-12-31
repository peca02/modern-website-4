import { gsap } from "@/lib/gsap";
import { watchJumps } from "@/lib/jump";
import { loadSnapshot } from "@/lib/loadClock";
import { store } from "@/lib/store";
import type { SoundEngine } from "./engine.ts";

/**
 * Turns the site's sound on and off (docs/ART_DIRECTION.md, Sound). Nothing of it exists before the visitor's first click:
 * the click itself makes the AudioContext, since no other moment may start one in Safari, and the engine's code loads after
 * it. The context rests whenever nothing is to be heard: turned off, or while the tab is hidden.
 */

/** Seconds past the engine's own fade before the context rests, so nothing is cut. */
const margin = 0.1;

let context: AudioContext | null = null;
let engine: SoundEngine | null = null;
let loading = false;
let resting: gsap.core.Tween | null = null;

/** A browser may refuse to start or stop it for a moment (a call coming in on a phone); the next click asks again. */
const refused = () => undefined;

function apply(): void {
  if (!context) return;
  const audible = store.sound.enabled && !document.hidden;
  resting?.kill();
  resting = null;
  if (audible) {
    context.resume().catch(refused);
    engine?.turn(true);
    return;
  }
  const seconds = engine?.turn(false) ?? 0;
  // A hidden tab draws no frames, so the ticker would not come to it.
  if (document.hidden) context.suspend().catch(refused);
  else resting = gsap.delayedCall(seconds + margin, () => context?.suspend().catch(refused));
}

async function load(into: AudioContext): Promise<void> {
  const [{ createSoundEngine }, { createCues }] = await Promise.all([import("./engine.ts"), import("./cues.ts")]);
  const made = createSoundEngine(into);
  const cue = createCues(made, () => loadSnapshot().scene === "ready");
  const jumped = watchJumps();
  engine = made;
  cue(true);
  let ran = false;
  gsap.ticker.add(() => {
    const jump = jumped();
    const runs = into.state === "running";
    // What happened while nothing was heard does not sound afterwards.
    if (runs) cue(jump || !ran);
    ran = runs;
  });
  apply();
}

/** Called in the visitor's click. */
export function setSound(on: boolean): void {
  store.sound.enabled = on;
  if (!context) {
    if (!on) return;
    context = new AudioContext();
    document.addEventListener("visibilitychange", apply);
  }
  if (!engine && !loading) {
    loading = true;
    load(context).catch(() => {
      // The code did not arrive; the next click asks for it again.
      loading = false;
    });
  }
  apply();
}
