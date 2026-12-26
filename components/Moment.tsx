import type { ReactNode } from "react";
import type { MomentId } from "@/lib/beats";

/**
 * Holds what shows only while the scene shows what it speaks of (lib/beats.ts moments; docs/ART_DIRECTION.md, Layout and
 * framing). The texts inside come and go by it (components/TextMotion.tsx).
 */
export function Moment({ id, children }: Readonly<{ id: MomentId; children: ReactNode }>) {
  return <div data-moment={id}>{children}</div>;
}
