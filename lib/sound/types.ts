import type { Levels } from "./levels.ts";

/** What the continuous layers follow: a pure function of the story, the visitor's eye and the ship. */
export type SoundState = {
  /** Story position, 0 to 11 (lib/beats.ts at(chapter, fraction)). */
  position: number;
  /** 0 at low water, 1 at high water (lib/beats.ts tide). */
  tide: number;
  /** The factor on every wave's height (lib/beats.ts seaState): 0.8 at dawn, 1 by day, 1.8 in the storm, 0.6 in the calm. */
  sea: number;
  /** The visitor's eye: metres above the water, and metres from the tower's axis. */
  height: number;
  distance: number;
  /** The ship's speed as a share of her full way, 0 to 1 (only after the visitor's right answer in Landfall). */
  way: number;
  /** The storm, each 0 to 1 (scene/direction.ts stormAt): the closed sky with its wind, the sea, the rain. */
  storm: { sky: number; sea: number; rain: number };
};

export type SoundEvent =
  /** A stone set in its seat; tonnes. `closing`: the one the visitor lowers himself, the loudest and fullest. */
  | { kind: "stone"; weight: number; closing: boolean }
  /** A part of the rooms or the iron set in place. */
  | { kind: "part"; material: "timber" | "iron" }
  /** One tooth of the clockwork's ratchet as the crank winds; `winding` 0 to 100; `back`: let back instead of wound. */
  | { kind: "tick"; winding: number; back: boolean }
  /**
   * The lamp's flame catches (`lit`) or dies: its level over the seconds since then (scene/direction.ts lampCatch,
   * lampDying), over `seconds`.
   */
  | { kind: "flame"; lit: boolean; level: (seconds: number) => number; seconds: number }
  /** The climax: the light strikes out over the sea. */
  | { kind: "flash" }
  | { kind: "shipHorn" }
  /**
   * A storm crest breaks on the tower (lib/lighthouse/storm.ts Break): strength 0 to 1, `age` the seconds since it stood
   * at the strike (it reaches the tower strikeToFace later), `id` seeds it.
   */
  | { kind: "break"; strength: number; age: number; id: number };

export type EventKind = SoundEvent["kind"];

/** The continuous layers, then the event kinds: one fader each. */
export const layerIds = ["sea", "wind", "room", "rain"] as const;
export const eventKinds = ["stone", "part", "tick", "flame", "flash", "shipHorn", "break"] as const satisfies readonly EventKind[];

export type SoundId = (typeof layerIds)[number] | EventKind;
export const soundIds: readonly SoundId[] = [...layerIds, ...eventKinds];

/** One continuous layer. */
export type Layer = {
  /** Follows the levels, at once or easing over its own time. */
  follow(levels: Levels, now: number, atOnce: boolean): void;
  /** Loops of its own that are not heard from the start, made ahead one a frame, or when first heard. */
  readonly prepare: readonly (() => void)[];
};
