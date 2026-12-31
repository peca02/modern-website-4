import { at, seaState } from "@/lib/beats";
import {
  beamArrival,
  boardArrival,
  clockworkAt,
  clockworkStages,
  closingProgress,
  closingShown,
  createReadings,
  itemArrival,
  lanternArrival,
  readingsAt,
  shipSpeedAt,
  treadArrival,
  tubeArrival,
} from "@/lib/build";
import { items } from "@/lib/lighthouse/rooms";
import { lanternParts } from "@/lib/lighthouse/lantern";
import { breaksAt, createBreaks } from "@/lib/lighthouse/storm";
import { tideHeight } from "@/lib/lighthouse/tide";
import type { SoundEngine, SoundState } from "./engine.ts";
import { store } from "@/lib/store";
import { createPose, createStorm, lampCatch, lampDying, lampFlame, poseAt, stormAt } from "@/scene/direction";
import { waveTime } from "@/scene/storm/waves";

/**
 * Hears the story: once a frame it reads what the page and the scene stand at and gives the sound engine the state its
 * layers follow and the events that happened since the last frame. Only what the visitor sees happen sounds: nothing on a
 * jump, on a page opened past it, or on scrolling back (docs/ART_DIRECTION.md, Sound).
 */

const firstLight = at("first-light", 0);

/** The gallery's and the deck's granite, tonnes a slab. */
const slabWeight = 1.2;

/** Longer than this between two frames, seconds of the storm's time, is no run of it but a set of its waves anew. */
const longestStep = 2;

/** Story positions at which parts are set, in order; those set together count as one. */
function sets(arrivals: readonly (readonly [number, number])[]): Float64Array {
  return Float64Array.from([...new Set(arrivals.map(([, set]) => set))].sort((a, b) => a - b));
}

const granite = sets(lanternArrival.filter((_, i) => lanternParts[i]?.material === "granite"));
const timber = sets([...boardArrival, ...itemArrival.filter((_, i) => items[i]?.solids[0]?.material === "wood")]);
const iron = sets([
  ...treadArrival,
  ...beamArrival.flat(),
  ...tubeArrival,
  ...itemArrival.filter((_, i) => items[i]?.solids[0]?.material === "iron"),
  ...lanternArrival.filter((_, i) => {
    const material = lanternParts[i]?.material;
    return material !== "granite" && material !== "glass";
  }),
]);

/** How many of them are set at this story position. */
function setBy(list: Float64Array, position: number): number {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((list[middle] ?? 0) <= position) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** `live`: whether the scene's clock runs, on which the storm's waves break. */
export function createCues(engine: SoundEngine, live: () => boolean): (jumped: boolean) => void {
  const readings = createReadings();
  const pose = createPose();
  const storm = createStorm();
  const breaks = createBreaks();
  const state: SoundState = { position: 0, tide: 0, sea: 1, height: 0, distance: 0, way: 0, storm: { sky: 0, sea: 0, rain: 0 } };
  const seen = { stones: 0, weight: 0, closed: false, granite: 0, timber: 0, iron: 0, wound: 0, crank: 0, right: false, waves: Number.NaN };
  let first = true;

  return (jumped) => {
    const { story, interaction, viewport } = store;
    const { position } = story;
    const still = store.motion === "still";
    const wound = clockworkAt(position, interaction.crank, still);
    const quiet = jumped || first;
    first = false;
    if (jumped) engine.hush();

    poseAt(position, viewport.width / viewport.height, pose, wound, store.ship);
    stormAt(position, storm);
    state.position = position;
    state.tide = store.tide;
    state.sea = seaState(position);
    state.height = pose.eye.y - tideHeight(store.tide);
    state.distance = Math.hypot(pose.eye.x, pose.eye.z);
    state.way = shipSpeedAt(interaction.shipUnderWay);
    state.storm.sky = storm.sky;
    state.storm.sea = storm.sea;
    state.storm.rain = storm.rain;
    engine.follow(state);

    const closing = closingShown(closingProgress(position, interaction.stone), still);
    readingsAt(position, closing, readings);
    const closed = closing >= 1;
    const stones = readings.stones;
    const { weight } = readings;
    if (!quiet) {
      if (closed && !seen.closed) engine.play({ kind: "stone", weight: weight - seen.weight, closing: true });
      else if (stones > seen.stones) engine.play({ kind: "stone", weight: (weight - seen.weight) / (stones - seen.stones), closing: false });
    }
    seen.stones = stones;
    seen.weight = weight;
    seen.closed = closed;

    const slabs = setBy(granite, position);
    if (!quiet && slabs > seen.granite) engine.play({ kind: "stone", weight: slabWeight, closing: false });
    seen.granite = slabs;
    const boards = setBy(timber, position);
    if (!quiet && boards > seen.timber) engine.play({ kind: "part", material: "timber" });
    seen.timber = boards;
    const irons = setBy(iron, position);
    if (!quiet && irons > seen.iron) engine.play({ kind: "part", material: "iron" });
    seen.iron = irons;

    if (!quiet) {
      const up = wound > seen.wound;
      // The visitor lets it back by the crank; the keeper's winding falls only with the scroll, which is silent.
      const back = wound < seen.wound && interaction.crank < seen.crank && position >= firstLight;
      if ((up || back) && Math.floor(wound) !== Math.floor(seen.wound)) engine.play({ kind: "tick", winding: wound, back });
      const { lamp } = clockworkStages;
      if (up && wound >= lamp && seen.wound < lamp) engine.play({ kind: "flame", lit: true, level: lampCatch, seconds: lampFlame.catchSeconds });
      if (back && wound < lamp && seen.wound >= lamp) engine.play({ kind: "flame", lit: false, level: lampDying, seconds: lampFlame.dieSeconds });
      if (up && wound >= 100 && seen.wound < 100) engine.play({ kind: "foghorn" });
    }
    seen.wound = wound;
    seen.crank = interaction.crank;

    const right = interaction.landfall === "right";
    if (!quiet && right && !seen.right) engine.play({ kind: "shipHorn" });
    seen.right = right;

    if (storm.sea > 0 && live() && !still && !store.clock.frozen) {
      const now = waveTime();
      const step = now - seen.waves;
      if (!quiet && step > 0 && step < longestStep) {
        for (const { height, age, strength, id } of breaksAt(now, breaks)) {
          if (height > 0 && age < step) engine.play({ kind: "break", strength: strength * storm.sea, age, id });
        }
      }
      seen.waves = now;
    } else {
      seen.waves = Number.NaN;
    }
  };
}
