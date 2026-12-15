import { at } from "@/lib/beats";
import { crankWound } from "@/lib/build";
import { store } from "@/lib/store";

const firstLight = at("first-light", 0);

/**
 * How far the clockwork is wound now (0 to 100), as the scene shows it: run down above First light, where the tower
 * is dark, then the keeper's winding with the visitor's on top of it (lib/build.ts crankWound). The weight, the lamp
 * and the lens read this one value.
 */
export function clockworkWound(): number {
  const position = store.story.position;
  if (position < firstLight) return 0;
  return crankWound(position, store.interaction.crank, store.motion === "still");
}
