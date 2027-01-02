import { walkAt, walkingEye, walkLength } from "@/lib/lighthouse/interior";
import { lensPassage } from "@/lib/lighthouse/lantern";
import { simplified, trace, type Point } from "@/lib/drawing/trace";
import { across, toward } from "@/lib/drawing/view";

/**
 * The keeper's way in The climb: in at the door, up every flight to the deck and into the lens, at the height of the
 * hand that carries the lamp. Where it runs in the cut-away half, before the sheet, it is drawn apart.
 */
const hand = 0.9;
const pace = 0.1;

type Step = { readonly at: Point; readonly before: boolean };

const stair = Array.from({ length: Math.floor(walkLength / pace) + 1 }, (_, k): Step => {
  const { x, y, z } = walkAt(k * pace, { x: 0, y: 0, z: 0 });
  return { at: [across(x, z), y + hand], before: toward(x, z) > 0 };
});

/** From the deck to the lamp: the passage's line up to where it first comes round the flame. */
const intoLens = lensPassage.slice(0, 3).map(([x, y, z], k): Step => ({ at: [across(x, z), k === 0 ? y - walkingEye + hand : y], before: toward(x, z) > 0 }));

const runs = [...stair, ...intoLens].reduce<{ readonly before: boolean; readonly line: Point[] }[]>((list, step) => {
  const last = list[list.length - 1];
  if (last && last.before === step.before) last.line.push(step.at);
  else list.push({ before: step.before, line: [...(last?.line.slice(-1) ?? []), step.at] });
  return list;
}, []);

const drawn = (before: boolean) =>
  trace((path) => {
    for (const run of runs) if (run.before === before) path.open(simplified(run.line, 0.02));
  });

export const wayBehind = drawn(false);
export const wayBefore = drawn(true);
