import { Vector4, type IUniform } from "three";
import { shipSpeedAt } from "@/lib/build";
import { shipHull, shipPoint } from "@/lib/lighthouse/ship";
import { tideHeight } from "@/lib/lighthouse/tide";
import { float } from "@/lib/lighthouse/glsl";
import { store } from "@/lib/store";

/**
 * The white water of Landfall's ship under way (docs/ART_DIRECTION.md, Signature moments 6), for scene/sea/Sea.tsx: the
 * wave her bow throws aside, wider than a real one so that it shows past her rail, and broken water in a lane beside her
 * course. The lane's patches stand still in the world, so they stream past the rail as she sails: at the rail, which moves
 * with the eye, nothing else in the dark sea shows her way. Both come and go with her speed; while she lies still
 * nothing is computed.
 */
export const wakeUniforms = {
  /** Her speed as a share of full, 0 to 1. */
  uWake: { value: 0 },
  /** Her stem on the water (x, z) and her heading's sine and cosine. */
  uWakeStem: { value: new Vector4() },
} satisfies Record<string, IUniform>;

const stem = { x: 0, y: 0, z: 0 };

export function updateWake(): void {
  wakeUniforms.uWake.value = store.motion === "still" ? 0 : shipSpeedAt(store.interaction.shipUnderWay);
  if (wakeUniforms.uWake.value <= 0) return;
  const { heading } = store.ship;
  shipPoint(0, 0, -shipHull.stem, store.ship, tideHeight(store.tide), stem);
  wakeUniforms.uWakeStem.value.set(stem.x, stem.z, Math.sin(heading), Math.cos(heading));
}

/** Metres, by eye: how wide the bow wave spreads and over how much hull, and the lane's width and reach ahead of the stem. */
const wake = { spread: 15, over: 9, laneWidth: 17, laneAhead: 80 } as const;

/** wakeFoam(p): the cover of white water at a point of the sea, 0 to 1. Needs noiseGlsl. */
export const wakeGlsl = /* glsl */ `
uniform float uWake;
uniform vec4 uWakeStem;

float wakeFoam(vec2 p) {
  vec2 from = p - uWakeStem.xy;
  float ahead = dot(from, vec2(uWakeStem.z, -uWakeStem.w));
  float aside = abs(dot(from, vec2(uWakeStem.w, uWakeStem.z)));
  if (aside > 40.0 || ahead > 90.0 || ahead < -60.0) return 0.0;
  float aft = max(-ahead, 0.0);
  float rough = gradientNoise(p * 0.35).x;
  float front = 1.0 + ${float(wake.spread)} * (1.0 - exp(-aft / ${float(wake.over)})) + 1.2 * rough;
  float off = (aside - front) / (0.5 + 0.08 * aft);
  float bow = smoothstep(1.5, 0.0, ahead) * exp(-aft / 30.0);
  float crest = exp(-off * off);
  float sheet = 0.6 * smoothstep(0.5, -0.5, aside - front) * exp(-aft / 16.0);
  float lane = smoothstep(${float(wake.laneWidth)}, ${float(wake.laneWidth * 0.55)}, aside + 2.0 * rough) * smoothstep(${float(wake.laneAhead)}, ${float(wake.laneAhead * 0.35)}, ahead);
  float patches = 0.95 * smoothstep(-0.1, 0.16, gradientNoise(p * 0.2 + 4.7).x);
  // Seen from over the bow the lane would lie on the open sea ahead without a ship, so it goes as the eye leaves her.
  patches *= 1.0 - smoothstep(-16.5, -11.0, dot(cameraPosition.xz - uWakeStem.xy, vec2(uWakeStem.z, -uWakeStem.w)));
  // Torn fine, so the water near the rail reads as froth and not as plates.
  float torn = 0.72 + 0.6 * gradientNoise(p * 1.7).x + 0.5 * gradientNoise(p * 4.3 + 1.9).x;
  return clamp(uWake * torn * max(bow * max(crest, sheet), lane * patches), 0.0, 1.0);
}
`;
