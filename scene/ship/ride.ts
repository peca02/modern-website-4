import { seaState } from "@/lib/beats";
import { rideWaves, shipCourse } from "@/lib/lighthouse/ship";
import { tiers } from "@/lib/quality";
import { store, type Store } from "@/lib/store";
import { shipTurnAt } from "@/scene/direction";

/**
 * Lays Landfall's ship (lib/lighthouse/ship.ts) for this frame: her heading, from the first course toward safe water as she
 * turns, and her heave, pitch and roll on the waves the sea draws at the scene clock's time (the tier's wave count and
 * the sea state, scene/sea/Sea.tsx). With reduced motion she lies still and level.
 */
export function advanceShip(ship: Store["ship"], position: number): Store["ship"] {
  ship.turn = shipTurnAt(position);
  ship.heading = shipCourse.heading + shipCourse.turn * ship.turn;
  if (store.motion === "still") {
    ship.heave = 0;
    ship.pitch = 0;
    ship.roll = 0;
    return ship;
  }
  rideWaves(ship, store.clock.time, tiers[store.tier].waves, seaState(position));
  return ship;
}
