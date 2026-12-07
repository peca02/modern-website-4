import { AnchorLabel } from "@/components/AnchorLabel";
import { anchorLabels } from "@/lib/content";
import { reefTop } from "@/lib/lighthouse/reef";
import { bed, stones } from "@/lib/lighthouse/tower";

/**
 * The fixed layer of labels that point at the build, outside the smooth-scroll wrapper. Decorative for assistive
 * technology: each label repeats what its chapter's text says (docs/ART_DIRECTION.md, Visual signature).
 */
export function AnchorLabels() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <AnchorLabel id="bed" text={anchorLabels.bed(reefTop - bed.floor)} />
      <AnchorLabel id="first-course" text={anchorLabels.firstCourse(stones.filter((stone) => stone.course === 0).length)} />
    </div>
  );
}
