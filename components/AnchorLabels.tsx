import { AnchorLabel } from "@/components/AnchorLabel";
import { anchorLabels } from "@/lib/content";
import { bedDepth, countIn, firstCourseStones, panelRings, tubeLength } from "@/lib/figures";
import { treads } from "@/lib/lighthouse/interior";
import { lens, weightMass } from "@/lib/lighthouse/lantern";
import { door, windows } from "@/lib/lighthouse/openings";
import { bunk, deskSize, rangeSize } from "@/lib/lighthouse/rooms";
import { courses } from "@/lib/lighthouse/tower";

const doorHeight = (courses[door.course + door.courses - 1]?.top ?? 0) - (courses[door.course]?.bottom ?? 0);

/**
 * The fixed layer of labels that point at the build, outside the smooth-scroll wrapper. Decorative for assistive
 * technology: each label repeats what its chapter's text says (docs/ART_DIRECTION.md, Visual signature).
 */
export function AnchorLabels() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <AnchorLabel id="bed" ground="pale-portrait" text={anchorLabels.bed(bedDepth)} />
      <AnchorLabel id="first-course" ground="pale" text={anchorLabels.firstCourse(firstCourseStones.length)} />
      <AnchorLabel id="door" ground="pale" text={anchorLabels.door(doorHeight)} />
      <AnchorLabel id="stair" ground="pale" text={anchorLabels.stair(treads.length)} />
      <AnchorLabel id="weight-tube" ground="pale" text={anchorLabels.weightTube(tubeLength)} />
      <AnchorLabel id="windows" ground="pale" text={anchorLabels.windows(windows.length)} />
      <AnchorLabel id="casks" text={anchorLabels.casks(countIn("store", "cask"))} />
      <AnchorLabel id="range" text={anchorLabels.range(rangeSize.width)} />
      <AnchorLabel id="bunks" text={anchorLabels.bunks(bunk.length)} />
      <AnchorLabel id="armchairs" text={anchorLabels.armchairs(countIn("sitting", "armchair"))} />
      <AnchorLabel id="desk" text={anchorLabels.desk(deskSize.width)} />
      <AnchorLabel id="bullseye" ground="pale" text={anchorLabels.bullseye(lens.panels)} />
      <AnchorLabel id="prism-ring" ground="pale" text={anchorLabels.prismRing(panelRings)} />
      <AnchorLabel id="clockwork" text={anchorLabels.clockwork(lens.turn)} />
      <AnchorLabel id="weight" text={anchorLabels.weight(weightMass)} />
    </div>
  );
}
