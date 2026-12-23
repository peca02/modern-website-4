import { Vector4, type IUniform } from "three";
import { breakCount, breaksAt, createBreaks } from "@/lib/lighthouse/storm";
import { tideHeight } from "@/lib/lighthouse/tide";
import { store } from "@/lib/store";
import { createStorm, stormAt, stormTime } from "@/scene/direction";

/**
 * The storm's breaks as this frame shows them (lib/lighthouse/storm.ts), the newest first, for everything a wave throws
 * when it strikes the tower: the spray (scene/storm/Spray.tsx), the water on the wall (scene/storm/WallWater.tsx) and the
 * white water it leaves on the sea (scene/sea/Sea.tsx).
 */
export const breakUniforms = {
  /** Seconds since the crest stood at the strike, its throw in metres a second, how much of a break it is and its own number, 0 to 1. */
  uBreaks: { value: Array.from({ length: breakCount }, () => new Vector4(1e3, 0, 0, 0)) },
  /** How high each crest stood, metres above chart datum. */
  uBreakTops: { value: new Float32Array(breakCount) },
} satisfies Record<string, IUniform>;

const breaks = createBreaks();
const storm = createStorm();

/** The golden ratio's fraction, whose multiples spread evenly: neighbouring breaks get numbers far apart. */
const golden = 0.618034;

/** Written once a frame by the Director. A break grows and falls with the storm's sea; without it nothing is searched. */
export function updateBreaks(): void {
  const { position } = store.story;
  const { sea } = stormAt(position, storm);
  if (sea <= 0) {
    breakUniforms.uBreaks.value.forEach((entry) => entry.setZ(0));
    return;
  }
  const still = tideHeight(store.tide);
  breaksAt(stormTime(position, store.clock.time, store.motion === "still"), breaks).forEach((entry, k) => {
    const number = entry.id * golden;
    breakUniforms.uBreaks.value[k]?.set(entry.age, entry.speed * Math.sqrt(sea), entry.strength * sea, number - Math.floor(number));
    breakUniforms.uBreakTops.value[k] = still + entry.height * sea;
  });
}
