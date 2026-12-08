import { AnchorLabel } from "@/components/AnchorLabel";
import { anchorLabels } from "@/lib/content";
import { treads, weightTube } from "@/lib/lighthouse/interior";
import { door, windows } from "@/lib/lighthouse/openings";
import { reefTop } from "@/lib/lighthouse/reef";
import { bed, courses, stones } from "@/lib/lighthouse/tower";

const doorHeight = (courses[door.course + door.courses - 1]?.top ?? 0) - (courses[door.course]?.bottom ?? 0);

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
    </div>
  );
}
