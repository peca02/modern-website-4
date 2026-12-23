import { seaState } from "@/lib/beats";
import { shipAheadAt, shipTurnAt } from "@/lib/build";
import { rideWaves, shipCourse } from "@/lib/lighthouse/ship";
import { tiers } from "@/lib/quality";
import { store, type Store } from "@/lib/store";

/**
 * Lays Landfall's ship (lib/lighthouse/ship.ts) for this frame: her heading, from the first course toward safe water as she
 * turns (by the visitor's right answer or by the story, lib/build.ts shipTurnAt), the way she makes after that answer, and her heave, pitch and roll on the waves the sea draws at the scene clock's time (the tier's wave count and
 * the sea state, scene/sea/Sea.tsx). With reduced motion she lies still and level.
 */
export function advanceShip(ship: Store["ship"], position: number): Store["ship"] {
  const still = store.motion === "still";
  ship.turn = shipTurnAt(position, store.interaction.shipTurn, still);
  ship.heading = shipCourse.heading + shipCourse.turn * ship.turn;
  ship.ahead = shipAheadAt(store.interaction.shipUnderWay);
  if (still) {
    ship.heave = 0;
    ship.pitch = 0;
    ship.roll = 0;
    return ship;
  }
  rideWaves(ship, store.clock.time, tiers[store.tier].waves, seaState(position));
  return ship;
}
