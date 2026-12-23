import { seaState, shipWay } from "@/lib/beats";
import { shipAheadAt, shipSpeedAt, shipTurnAt } from "@/lib/build";
import { rideWaves, shipCourse } from "@/lib/lighthouse/ship";
import { tiers } from "@/lib/quality";
import { store, type Store } from "@/lib/store";
import { smoothstep } from "@/lib/track";
import { updateWake } from "@/scene/ship/wake";

/**
 * Lays Landfall's ship (lib/lighthouse/ship.ts) for this frame: her heading, from the first course toward safe water as
 * she turns (by the visitor's right answer or by the story, lib/build.ts shipTurnAt), the way she makes after that answer,
 * her bow rising with her speed, and her heave, pitch and roll on the waves the sea draws at the scene clock's time (the
 * tier's wave count and the sea state, scene/sea/Sea.tsx); then the white water she makes (scene/ship/wake.ts). With
 * reduced motion she lies still and level.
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
    updateWake();
    return ship;
  }
  rideWaves(ship, store.clock.time, tiers[store.tier].waves, seaState(position));
  ship.pitch += shipWay.lift * smoothstep(0, 1, shipSpeedAt(store.interaction.shipUnderWay));
  updateWake();
  return ship;
}
