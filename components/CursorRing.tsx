/** The cursor's ring in CSS pixels: its radius, and half its own small layer, which holds it at its largest with its halo. */
export const cursorRing = { radius: 14, reach: 24 } as const;

const { radius, reach } = cursorRing;

/** The cursor's ring (components/Cursor.tsx) with its halo of the other colour, lamp where a parent `group` carries data-dark. */
export function CursorRing() {
  return (
    <svg viewBox={`0 0 ${2 * reach} ${2 * reach}`} aria-hidden="true" focusable="false" className="size-full fill-none">
      <circle cx={reach} cy={reach} r={radius} strokeWidth={3.4} className="stroke-lamp/30 group-data-dark:stroke-chart-ink/30" />
      <circle cx={reach} cy={reach} r={radius} strokeWidth={1.4} className="stroke-chart-ink group-data-dark:stroke-lamp" />
    </svg>
  );
}
