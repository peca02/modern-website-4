import { beddingPlane, reefHeight, reefJoint, strataThickness, type Gradient } from "@/lib/lighthouse/reef";
import { bed, sectionAlong, sectionNormal } from "@/lib/lighthouse/tower";
import { generator } from "@/lib/random";
import { simplified, steps, trace, type Point } from "@/lib/drawing/trace";

/** What the tower stands on and under: the cut reef and the rock behind it, the sea, the night's stars. */

/** The reef is drawn this far to either side, its foot under every frame; near the tower its edge is drawn finer. */
const reach = 80;
const near = 42;
const foot = -9;
const nearStep = 0.3;
const farStep = 1;

const onCut = (u: number, toward = 0): readonly [x: number, z: number] => [u * sectionAlong[0] + toward * sectionNormal[0], u * sectionAlong[1] + toward * sectionNormal[1]];
const rockAt = (u: number) => reefHeight(...onCut(u));

const places = (step: number) => [
  ...steps(-reach, -near, (reach - near) / farStep),
  ...steps(-near, near, Math.round((2 * near) / step)).slice(1, -1),
  ...steps(near, reach, (reach - near) / farStep),
];

const side = (sign: 1 | -1) => places(nearStep).filter((u) => u * sign > bed.radius).map((u): Point => [u, rockAt(u)]);
const cutEdge = simplified(
  [
    ...side(-1),
    [-bed.radius, rockAt(-bed.radius)],
    [-bed.radius, bed.floor],
    [bed.radius, bed.floor],
    [bed.radius, rockAt(bed.radius)],
    ...side(1),
  ],
  0.03,
);

const grounded = (edge: readonly Point[]): Point[] => [...edge, [reach, foot], [-reach, foot]];
export const rock = trace((path) => path.closed(grounded(cutEdge)));

/** The rock's skyline behind the cut: the highest of it along each line of sight. */
export const rockBehind = trace((path) => {
  const depths = steps(-0.5, -34, 67);
  const skyline = places(0.4).map((u): Point => [u, Math.max(...depths.map((toward) => reefHeight(...onCut(u, toward))))]);
  path.closed(grounded(simplified(skyline, 0.05)));
});

/** The rock's height over a place on the cut, the bed's floor inside the bed. */
const roof = (u: number) => (Math.abs(u) <= bed.radius ? bed.floor : rockAt(u));

/**
 * The gneiss in the cut: its bedding planes straight across the face as they dip, a few thinner leaves of it between them
 * in broken lines, and the reef's joints running down through both.
 */
const strataReach = 64;
const strataFoot = -7.6;
const skin = 0.1;

export const strata = trace((path) => {
  const random = generator(11);
  const us = steps(-strataReach, strataReach, strataReach * 4);
  const leaf = (layer: number, from: number, to: number) => {
    const level = (u: number) => beddingPlane(layer, ...onCut(u));
    const inside = (u: number) => level(u) < roof(u) - skin && level(u) > strataFoot;
    let run: number[] = [];
    const end = () => {
      const [first] = run;
      const last = run[run.length - 1];
      if (first !== undefined && last !== undefined && last - first > 0.4) path.segment([first, level(first)], [last, level(last)]);
      run = [];
    };
    for (const u of us) {
      if (u < from || u > to) continue;
      if (inside(u)) run.push(u);
      else end();
    }
    end();
  };
  const highest = Math.ceil(12 / strataThickness);
  for (let layer = -highest * 2; layer <= highest; layer += 1) {
    leaf(layer, -strataReach, strataReach);
    for (let u = -near + random() * 9; u < near; u += 5 + random() * 12) leaf(layer + 0.25 + random() * 0.5, u, u + 1.5 + random() * 5);
  }
});

export const rockJoints = trace((path) => {
  const slope: Gradient = { x: 0, z: 0 };
  const us = steps(-strataReach, strataReach, strataReach * 20);
  const open = us.map((u) => reefJoint(...onCut(u), slope));
  us.forEach((u, i) => {
    const here = open[i] ?? 0;
    if (here < 0.3 || here < (open[i - 1] ?? 1) || here <= (open[i + 1] ?? 1)) return;
    const top = roof(u);
    path.segment([u, top], [u + 0.25 * here, Math.max(strataFoot, top - 7 * here)]);
  });
});

/**
 * The sea as an engraver rules it, as one stretch that repeats: its surface with the swell in it, standing at 0, then
 * level lines that part and thin out as they go down. The water before a standing tower's foot is the page's own colour.
 */
export const seaStretch = 48;

const swell = simplified(
  steps(0, seaStretch, 120).map((u): Point => {
    const wave = (count: number, phase: number) => Math.sin((2 * Math.PI * count * u) / seaStretch + phase);
    return [u, 0.16 * wave(7, 0) + 0.1 * wave(3, 1) + 0.04 * wave(13, 2)];
  }),
  0.02,
);

export const seaSurface = trace((path) => path.open(swell));
export const seaBody = trace((path) => path.closed([...swell, [seaStretch, -1], [0, -1]]));
export const seaLines = trace((path) => {
  const random = generator(7);
  let level = -0.35;
  let gap = 0.34;
  for (let row = 0; row < 15; row += 1) {
    const start = random() * 3;
    const pause = () => 0.5 + random() * (0.8 + row * 0.45);
    let u = start;
    while (u < start + seaStretch - 2) {
      const end = Math.min(u + 2 + random() * (9 - row * 0.35), start + seaStretch - 0.6);
      path.segment([u, level], [end, level]);
      u = end + pause();
    }
    level -= gap;
    gap *= 1.15;
  }
});

/** The stars in three sizes, strewn over the sky beside and above the tower. */
const sky = { left: -50, right: 50, low: 8, high: 58 } as const;
export const stars = (() => {
  const random = generator(31);
  const found = Array.from({ length: 190 }, (): Point => [sky.left + random() * (sky.right - sky.left), sky.low + random() * (sky.high - sky.low)]);
  const size = (i: number) => (i % 7 === 0 ? "bright" : i % 3 === 0 ? "middling" : "faint");
  const dots = (wanted: string) =>
    trace((path) => {
      for (const at of found.filter((_, i) => size(i) === wanted)) path.dot(at);
    });
  return { faint: dots("faint"), middling: dots("middling"), bright: dots("bright") } as const;
})();
