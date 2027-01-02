/**
 * The flare mark: the chart's light flare, a teardrop whose point stands on the light, leaning as charts draw it. A
 * brand mark for the light label, the wordmark and the app icon, drawn from a circle and the two tangents to it from
 * the point. Decorative: it always stands beside words that name the light.
 */
const headRadius = 1;
const pointDistance = 3;
const lean = Math.PI / 6;

function turned(x: number, y: number): readonly [number, number] {
  return [x * Math.cos(lean) - y * Math.sin(lean), x * Math.sin(lean) + y * Math.cos(lean)];
}

const tangentX = headRadius * Math.sqrt(1 - (headRadius / pointDistance) ** 2);
const tangentY = headRadius ** 2 / pointDistance;
const [pointX, pointY] = turned(0, pointDistance);
const [rightX, rightY] = turned(tangentX, tangentY);
const [leftX, leftY] = turned(-tangentX, tangentY);
const minX = Math.min(-headRadius, pointX);
const maxY = Math.max(headRadius, pointY);
const n = (value: number) => Number(value.toFixed(4));

export const flareViewBox = [minX, -headRadius, headRadius - minX, maxY + headRadius].map(n).join(" ");
export const flarePath = `M${n(pointX)} ${n(pointY)}L${n(rightX)} ${n(rightY)}A${headRadius} ${headRadius} 0 1 0 ${n(leftX)} ${n(leftY)}Z`;

/** Where on its axis, from the head's centre toward the point, the mark looks centred: between the middle of its mass and that of its length. */
const middle = 0.8;

/** The view box of a square with the mark in its middle, as tall as this share of it (the site's icon). */
export function flareSquare(share: number): string {
  const side = (maxY + headRadius) / share;
  const [x, y] = turned(0, middle);
  return [x - side / 2, y - side / 2, side, side].map(n).join(" ");
}

export function FlareMark({ className }: Readonly<{ className?: string }>) {
  return (
    <svg viewBox={flareViewBox} aria-hidden="true" focusable="false" className={className}>
      <path d={flarePath} />
    </svg>
  );
}
