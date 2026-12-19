import { clockworkAt } from "@/lib/build";
import { store } from "@/lib/store";

/**
 * How far the clockwork is wound now (0 to 100), as the scene shows it: run down above First light, where the tower
 * is dark, then the keeper's winding with the visitor's on top of it (lib/build.ts clockworkAt). The weight, the lamp,
 * the lens and the climax read this one value.
 */
export function clockworkWound(): number {
  return clockworkAt(store.story.position, store.interaction.crank, store.motion === "still");
}
