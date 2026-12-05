import type { ReactNode } from "react";
import type { ChapterId } from "@/lib/beats";

/** Where the text sits (docs/ART_DIRECTION.md, Chapters: framing wide / portrait). */
export type Placement = "side" | "centre" | "bottom" | "closing";

const placementClass: Readonly<Record<Placement, string>> = {
  side: "col-span-full self-end md:col-span-9 wide:col-span-5 wide:self-center",
  centre: "col-span-full items-center self-center text-center md:col-span-8 md:col-start-3",
  bottom: "col-span-full self-end md:col-span-9 wide:col-span-5",
  closing: "col-span-full items-center self-end text-center md:col-span-8 md:col-start-3",
};

/**
 * A chapter in normal vertical flow. When motion is allowed the scroll driver sets data-pinned on it,
 * and the in-data-pinned: variant turns the flow into a one-screen stage that ScrollTrigger pins.
 */
export function Chapter({
  id,
  placement = "side",
  children,
}: Readonly<{ id: ChapterId; placement?: Placement; children: ReactNode }>) {
  return (
    <section id={id} data-chapter={id} aria-labelledby={`${id}-title`} className="relative">
      <div className="grid-page min-h-svh py-20 in-data-pinned:h-svh">
        <div className={`flex flex-col gap-6 ${placementClass[placement]}`}>{children}</div>
      </div>
    </section>
  );
}
