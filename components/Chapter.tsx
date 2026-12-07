import type { ReactNode } from "react";
import { chapterPlacement, type ChapterId, type Placement } from "@/lib/beats";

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
export function Chapter({ id, children }: Readonly<{ id: ChapterId; children: ReactNode }>) {
  const placement = chapterPlacement[id];
  return (
    <section id={id} data-chapter={id} aria-labelledby={`${id}-title`} className="relative">
      <div className="grid-page min-h-svh py-20 in-data-pinned:h-svh">
        <div data-text-column="" className={`flex flex-col gap-6 ${placementClass[placement]}`}>
          {children}
        </div>
      </div>
    </section>
  );
}
