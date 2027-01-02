import type { ReactNode } from "react";

/**
 * One place where lines take turns (lib/beats.ts moments), each child in the same grid cell while the chapter is
 * pinned, so the place keeps the room of its tallest; in ordinary flow, where every line shows, one under another.
 */
export function Turns({ centred = false, children }: Readonly<{ centred?: boolean; children: ReactNode }>) {
  return (
    <div
      className={`flex flex-col gap-6 in-data-pinned:grid in-data-pinned:*:col-start-1 in-data-pinned:*:row-start-1 ${centred ? "items-center drawn:items-start" : ""}`}
    >
      {children}
    </div>
  );
}
