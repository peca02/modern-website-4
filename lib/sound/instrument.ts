import type { Stage } from "./stage.ts";

/** What plays one kind of event. */
export type Instrument<Event> = {
  /** Its buffers, one a step: made ahead, one a frame, or when first needed. */
  readonly prepare: readonly (() => void)[];
  play(event: Event, stage: Stage): void;
};

/** Makes a thing when it is first asked for. */
export function lazily<Thing>(make: () => Thing): () => Thing {
  let made: { readonly thing: Thing } | null = null;
  return () => {
    made ??= { thing: make() };
    return made.thing;
  };
}

/** A value off its place by chance: up to `most` either way. */
export function off(random: () => number, most: number): number {
  return (random() * 2 - 1) * most;
}

/** The speed that moves a buffer's pitch by cents. */
export function speedOf(cents: number): number {
  return 2 ** (cents / 1200);
}
