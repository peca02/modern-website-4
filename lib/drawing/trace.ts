/**
 * The fallback drawings' lines (docs/ART_DIRECTION.md, Variants, Fallback). Everything in lib/drawing is computed once
 * on the server and never imported by a client component.
 *
 * A point of a drawing: metres across from the tower's axis, positive to the right, and metres above chart datum.
 */
export type Point = readonly [across: number, height: number];

/** An SVG path in whole units and short relative commands, since the drawings travel in the page's HTML. */
export class Trace {
  private readonly unit: number;
  private data = "";
  private x = 0;
  private y = 0;

  /** `unit`: how many of the path's units a metre has: centimetres, or millimetres for the top (trace.ts fine). */
  constructor(unit: number) {
    this.unit = unit;
  }

  get path(): string {
    return this.data;
  }

  open(points: readonly Point[]): this {
    return this.draw(points, false);
  }

  closed(points: readonly Point[]): this {
    return this.draw(points, true);
  }

  segment(from: Point, to: Point): this {
    return this.draw([from, to], false);
  }

  rect([left, low]: Point, [right, high]: Point): this {
    return this.draw([[left, low], [right, low], [right, high], [left, high]], true);
  }

  /** A dot for a pen with a round end: a line without length. */
  dot(at: Point): this {
    const [x, y] = this.place(at);
    this.data += `${this.move(x, y)}h0`;
    return this;
  }

  circle(centre: Point, radius: number): this {
    const [x, y] = this.place(centre);
    const r = Math.round(radius * this.unit);
    this.data += `${this.move(x + r, y)}a${r} ${r} 0 1 1${-2 * r} 0a${r} ${r} 0 1 1 ${2 * r} 0z`;
    return this;
  }

  private place([across, height]: Point): readonly [number, number] {
    return [Math.round(across * this.unit), Math.round(-height * this.unit)];
  }

  private move(x: number, y: number): string {
    // A path's first move is read from its origin even as a relative one, and the pairs after it stay relative.
    const command = `m${pair(x - this.x, y - this.y)}`;
    this.x = x;
    this.y = y;
    return command;
  }

  private draw(points: readonly Point[], closed: boolean): this {
    const placed = points.map((point) => this.place(point));
    const corners = placed.filter(([x, y], i) => x !== placed[i - 1]?.[0] || y !== placed[i - 1]?.[1]);
    const [first, ...rest] = corners;
    if (!first || rest.length === 0) return this;
    const last = rest[rest.length - 1];
    if (closed && last && last[0] === first[0] && last[1] === first[1]) rest.pop();
    this.data += this.move(first[0], first[1]);
    // Pairs that follow a move or a line are lines themselves, without a command of their own.
    let lines = true;
    for (const [x, y] of rest) {
      const dx = x - this.x;
      const dy = y - this.y;
      if (dx === 0 || dy === 0) {
        this.data += dx === 0 ? `v${dy}` : `h${dx}`;
        lines = false;
      } else {
        this.data += lines ? `${dx < 0 ? "" : " "}${pair(dx, dy)}` : `l${pair(dx, dy)}`;
        lines = true;
      }
      this.x = x;
      this.y = y;
    }
    if (closed) {
      this.data += "z";
      this.x = first[0];
      this.y = first[1];
    }
    return this;
  }
}

const pair = (a: number, b: number) => (b < 0 ? `${a}${b}` : `${a} ${b}`);

/** A path in centimetres. */
export function trace(draw: (path: Trace) => void): string {
  const path = new Trace(100);
  draw(path);
  return path.path;
}

/** How much the paths of `fine` are scaled down to stand among the others. */
export const fineScale = 0.1;

/** A path in millimetres, for the top, whose curves show steps in centimetres. */
export function fine(draw: (path: Trace) => void): string {
  const path = new Trace(100 / fineScale);
  draw(path);
  return path.path;
}

/** `count` + 1 numbers from one to the other. */
export function steps(from: number, to: number, count: number): number[] {
  return Array.from({ length: count + 1 }, (_, k) => from + ((to - from) * k) / count);
}

/** A line with fewer points, none of those left out farther than `tolerance` from it (Douglas and Peucker's way). */
export function simplified(points: readonly Point[], tolerance: number): Point[] {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || points.length < 3) return [...points];
  const along: Point = [last[0] - first[0], last[1] - first[1]];
  const length = Math.hypot(...along);
  let farthest = 0;
  let split = 0;
  points.forEach((point, i) => {
    const off: Point = [point[0] - first[0], point[1] - first[1]];
    const distance = length < 1e-6 ? Math.hypot(...off) : Math.abs(along[0] * off[1] - along[1] * off[0]) / length;
    if (distance > farthest) {
      farthest = distance;
      split = i;
    }
  });
  if (farthest <= tolerance) return [first, last];
  return [...simplified(points.slice(0, split + 1), tolerance).slice(0, -1), ...simplified(points.slice(split), tolerance)];
}

/** The outline round a cloud of points (Andrew's monotone chain). */
export function hull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly Point[]) => {
    const chain: Point[] = [];
    for (const point of list) {
      for (;;) {
        const a = chain[chain.length - 2];
        const b = chain[chain.length - 1];
        if (!a || !b || (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]) > 1e-9) break;
        chain.pop();
      }
      chain.push(point);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}
