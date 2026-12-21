import { store } from "@/lib/store";

/**
 * The render order of what stands behind the tower in most frames. The tower draws its parts at 0, its stencil passes at 1
 * and its caps at 2. As the site stands the sky draws before everything and the reef and the sea at 0, where three sorts by
 * material; with ?order=front (lib/perf.ts; temporary, phase 6b, step 6) all of them draw after the caps, the sky last,
 * so what the tower hides fails the depth test unshaded.
 */
export function drawAfterTower(part: "reef" | "sea" | "sky"): number {
  const front = store.perf.order === "front";
  switch (part) {
    case "reef":
      return front ? 3 : 0;
    case "sea":
      return front ? 4 : 0;
    case "sky":
      return front ? 5 : -1;
  }
}
