import { beam, beamApex } from "@/lib/light";
import { lantern, lens } from "@/lib/lighthouse/lantern";
import { towerRadius } from "@/lib/lighthouse/tower";
import { generator } from "@/lib/random";
import { steps, trace, fine, type Point } from "@/lib/drawing/trace";

/** The light: its beams to both sides of the lit lens, and the three lights on Landfall's horizon. */

/** The two side panels' beams leave 60° to either side of the eye's bearing, so the sheet shows this share of their length. */
const foreshortened = Math.sin((lens.panelWidth * (lens.panels - 1)) / 2);

/** How far from the axis a beam is drawn, by when its gradient has let it die. */
export const beamReach = 38;
const beamStart = lantern.glazing;

const halfWidth = (u: number) => (u / foreshortened + beamApex) * Math.tan(beam.spread);

/** The beam to the right, its heights from the focal plane; the one to the left is its mirror image. */
export const beamWedge = trace((path) =>
  path.closed([
    [beamStart, -halfWidth(beamStart)],
    [beamReach, -halfWidth(beamReach)],
    [beamReach, halfWidth(beamReach)],
    [beamStart, halfWidth(beamStart)],
  ]),
);
export const beamRays = trace((path) => {
  for (const share of steps(-1, 1, 8)) path.segment([beamStart, halfWidth(beamStart) * share], [beamReach, halfWidth(beamReach) * share]);
});
/** The glow in the air round the lit lantern. */
export const haloRadius = 5.2;

/**
 * The horizon as the ship sees it. Its own measure: a metre on the sheet is about fifty at sea, so a far tower stands
 * nine tenths of one high.
 */
const farScale = 0.021;
/** The waterline's height on the model, at the far towers' foot. */
const waterline = 4;
export const farLightHeight = (lens.focus - waterline) * farScale;
export const farHaloRadius = 0.62;
export const farLampRadius = 0.065;

/** The outside of the Anvil's own tower, as in the scene under all three lights. */
export const farTower = fine((path) => {
  const wall = steps(waterline, 45, 11).map((y): Point => [towerRadius(y), y]);
  const top: Point[] = [[3.5, 45], [3.5, 45.8], [2.4, 45.8], [2.4, 50], [1.3, 51.6]];
  const right = [...wall, ...top].map(([r, y]): Point => [r * farScale, (y - waterline) * farScale]);
  path.closed([...right, ...[...right].reverse().map(([u, y]): Point => [-u, y])]);
});

/** A light's broken streak on the swell before it. */
export const farStreak = fine((path) => {
  const random = generator(5);
  let level = -0.05;
  let gap = 0.06;
  for (let row = 0; row < 17; row += 1) {
    const half = (0.05 + 0.014 * row) * (0.5 + random());
    const off = (random() - 0.5) * 0.06 * (1 + row * 0.2);
    path.segment([off - half, level], [off + half, level]);
    level -= gap;
    gap *= 1.17;
  }
});

export const horizon = trace((path) => path.segment([-60, 0], [60, 0]));

/** The sea to the horizon, as one stretch that repeats: short lines close together far off, longer and sparser near by. */
export const offingStretch = 12;
export const offingLines = trace((path) => {
  const random = generator(9);
  let level = -0.06;
  let gap = 0.07;
  for (let row = 0; row < 26; row += 1) {
    const start = random() * 2;
    let u = start;
    while (u < start + offingStretch - 0.6) {
      const end = Math.min(u + (0.6 + random() * 2.4) * (0.5 + row * 0.16), start + offingStretch - 0.3);
      path.segment([u, level], [end, level]);
      u = end + (0.3 + random() * 1.4) * (0.6 + row * 0.12);
    }
    level -= gap;
    gap *= 1.16;
  }
});
