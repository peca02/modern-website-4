import { AnchorLabel } from "@/components/AnchorLabel";
import { anchorLabels } from "@/lib/content";
import { storeys, treads, weightTube, type StoreyId } from "@/lib/lighthouse/interior";
import { door, windows } from "@/lib/lighthouse/openings";
import { lens, weightMass } from "@/lib/lighthouse/lantern";
import { reefTop } from "@/lib/lighthouse/reef";
import { bunk, deskSize, items, rangeSize, type ItemKind } from "@/lib/lighthouse/rooms";
import { bed, courses, stones } from "@/lib/lighthouse/tower";

const doorHeight = (courses[door.course + door.courses - 1]?.top ?? 0) - (courses[door.course]?.bottom ?? 0);

/** How many items of a kind a storey holds, in both halves. */
const countIn = (storey: StoreyId, kind: ItemKind) => {
  const index = storeys.findIndex((s) => s.id === storey);
  return items.filter((item) => item.storey === index && item.kind === kind).length;
};

/**
 * The fixed layer of labels that point at the build, outside the smooth-scroll wrapper. Decorative for assistive
 * technology: each label repeats what its chapter's text says (docs/ART_DIRECTION.md, Visual signature).
 */
export function AnchorLabels() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <AnchorLabel id="bed" text={anchorLabels.bed(reefTop - bed.floor)} />
      <AnchorLabel id="first-course" text={anchorLabels.firstCourse(stones.filter((stone) => stone.course === 0).length)} />
      <AnchorLabel id="door" text={anchorLabels.door(doorHeight)} />
      <AnchorLabel id="stair" text={anchorLabels.stair(treads.length)} />
      <AnchorLabel id="weight-tube" text={anchorLabels.weightTube(weightTube.top - weightTube.bottom)} />
      <AnchorLabel id="windows" text={anchorLabels.windows(windows.length)} />
      <AnchorLabel id="casks" text={anchorLabels.casks(countIn("store", "cask"))} />
      <AnchorLabel id="range" text={anchorLabels.range(rangeSize.width)} />
      <AnchorLabel id="bunks" text={anchorLabels.bunks(bunk.length)} />
      <AnchorLabel id="armchairs" text={anchorLabels.armchairs(countIn("sitting", "armchair"))} />
      <AnchorLabel id="desk" text={anchorLabels.desk(deskSize.width)} />
      <AnchorLabel id="bullseye" text={anchorLabels.bullseye(lens.panels)} />
      <AnchorLabel id="prism-ring" text={anchorLabels.prismRing(lens.refractingRings + lens.catadioptricRings)} />
      <AnchorLabel id="clockwork" text={anchorLabels.clockwork(lens.turn)} />
      <AnchorLabel id="weight" text={anchorLabels.weight(weightMass)} />
    </div>
  );
}
