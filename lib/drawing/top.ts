import { glassBounds, lantern, lanternParts, lens, lensSections, railing, ringsOf, type LanternPart, type LensSection } from "@/lib/lighthouse/lantern";
import { masonryTop } from "@/lib/lighthouse/tower";
import { fine, hull, simplified, type Point, type Trace } from "@/lib/drawing/trace";
import { across, acrossAt, seen, towardAt } from "@/lib/drawing/view";

/** The gallery's railing, the lantern and the lens, which stand whole on the cut masonry; in millimetres (trace.ts fine). */

const shapesOf = (...kinds: string[]) => lanternParts.filter((part) => kinds.includes(part.kind)).flatMap((part) => part.shapes);
const outlinesOf = (...kinds: string[]) => shapesOf(...kinds).map((shape) => seen(shape).outline);

/** A ring of equal parts round the lantern reads as one level band. */
function band(path: Trace, ...kinds: string[]): void {
  const points = outlinesOf(...kinds).flat();
  const places = points.map(([u]) => u);
  const heights = points.map(([, y]) => y);
  path.rect([Math.min(...places), Math.min(...heights)], [Math.max(...places), Math.max(...heights)]);
}

const nearest = (part: LanternPart) => Math.max(...part.shapes.map((shape) => seen(shape).depth));

export const glassRoom = fine((path) => path.rect([-lantern.glazing, lantern.sill], [lantern.glazing, lantern.head]));

/** What of the pedestal stands above the sill, under which the base plates hide it. */
export const pedestal = fine((path) => {
  for (const part of lanternParts) {
    if (part.group !== "pedestal") continue;
    for (const { outline } of part.shapes.map(seen)) {
      if (outline.some(([, y]) => y > lantern.sill)) path.closed(outline.map(([u, y]): Point => [u, Math.max(y, lantern.sill)]));
    }
  }
});

/** The front edge of every ring in a panel, where the panel's joints and the glass's two levels leave it. */
function ringEdges(section: LensSection): Point[][] {
  const [c, s] = [Math.cos(section.centre), Math.sin(section.centre)];
  const bounds = glassBounds(section);
  const samples = 240;
  return ringsOf(section).flatMap((ring) => {
    const radius = Math.max(...ring.profile.map(([, rho]) => rho));
    const along = Math.max(...ring.profile.filter(([, rho]) => rho > radius - 0.01).map(([x]) => x));
    const runs: Point[][] = [[]];
    for (let k = 0; k <= samples; k += 1) {
      const turn = (2 * Math.PI * k) / samples - Math.PI / 2;
      const [side, y] = [radius * Math.cos(turn), radius * Math.sin(turn)];
      const [x, z] = [along * c - side * s, along * s + side * c];
      if (bounds.every(({ normal, offset }) => normal[0] * x + normal[1] * y + normal[2] * z >= offset)) runs[runs.length - 1]?.push([across(x, z), y + lens.focus]);
      else if ((runs[runs.length - 1]?.length ?? 0) > 0) runs.push([]);
    }
    return runs.filter((run) => run.length > 2);
  });
}

const panels = lensSections.filter((section) => section.kind === "panel");
const middlePanel = ringEdges(panels.reduce((best, panel) => (towardAt(1, panel.centre) > towardAt(1, best.centre) ? panel : best)));
/** The panel on the right; the one on the left is its mirror image. */
const sidePanel = ringEdges(panels.reduce((best, panel) => (acrossAt(1, panel.centre) > acrossAt(1, best.centre) ? panel : best)));

/** A ring's edge is drawn this true, metres. */
const ringTolerance = 0.0015;
const ringsIn = (edges: readonly Point[][]) =>
  fine((path) => {
    for (const edge of edges) path.open(simplified(edge, ringTolerance));
  });

export const middleRings = ringsIn(middlePanel);
export const sideRings = ringsIn(sidePanel);

const mirrored = (points: readonly Point[]) => points.map(([u, y]): Point => [-u, y]);

/** The bronze between the sections, as it stands toward the eye: each in its upright plane, its two faces a little apart. */
const astragals = lanternParts
  .filter((part) => part.kind === "astragal")
  .flatMap((part) => part.shapes)
  .flatMap((shape) => {
    if (shape.kind !== "slab" || towardAt(1, shape.angle) < -0.01) return [];
    const reach = acrossAt(1, shape.angle);
    const face = (towardAt(1, shape.angle) * shape.thickness) / 2;
    return (face > 1e-3 ? [-face, face] : [0]).map((offset) => shape.outline.map(([r, y]): Point => [r * reach + offset, y]));
  });

export const lensGlass = fine((path) => path.closed(simplified(hull([...sidePanel.flat(), ...mirrored(sidePanel.flat()), ...astragals.flat()]), 0.004)));
export const lensBronze = fine((path) => {
  for (const outline of astragals) path.closed(simplified(outline, 0.002));
  band(path, "lens base ring");
  band(path, "crown ring");
});

/** The lamp's light in the lens, once it burns. */
const glowRadius = 0.5;
export const glow = fine((path) => path.circle([0, lens.focus], glowRadius));

export const basePlates = fine((path) => band(path, "base plate", "door"));
export const basePlateJoints = fine((path) => {
  for (const shape of shapesOf("base plate", "door")) {
    const { outline, depth } = seen(shape);
    const places = outline.map(([u]) => u);
    const heights = outline.map(([, y]) => y);
    const right = Math.max(...places);
    if (depth > 0 && right < lantern.glazing - 0.1) path.segment([right, Math.min(...heights)], [right, Math.max(...heights)]);
  }
});

export const lanternFrame = fine((path) => {
  for (const part of lanternParts) {
    const [, cap] = part.shapes;
    if (part.kind === "mullion" && cap && nearest(part) > 0) path.closed(seen(cap).outline);
  }
  band(path, "sill");
  band(path, "glazing bar");
  band(path, "cornice");
});

const ventilator = outlinesOf("ventilator");
export const ventilatorNeck = fine((path) => {
  const [neck, , finial] = ventilator;
  if (finial) path.closed(finial);
  if (neck) path.closed(neck);
});
export const ventilatorBall = fine((path) => {
  const [, ball] = ventilator;
  if (ball) path.closed(ball);
});

export const dome = fine((path) => {
  path.closed(simplified(hull(outlinesOf("sheathing", "rib").flat()), 0.002));
  band(path, "eaves ring");
});
/** The dome's ribs on the near side, each the line of its back. */
export const domeRibs = fine((path) => {
  for (const shape of shapesOf("rib")) {
    if (shape.kind !== "revolved") continue;
    const angle = (shape.angles[0] + shape.angles[1]) / 2;
    if (towardAt(1, angle) <= 0) continue;
    const back = shape.profile.slice(0, shape.profile.length / 2);
    path.open(simplified(back.map(([r, y]): Point => [acrossAt(r, angle), y]), 0.0015));
  }
});

export const railings = fine((path) => {
  for (const part of lanternParts) {
    if (part.kind !== "stanchion" || nearest(part) < 0) continue;
    const places = part.shapes.flatMap((shape) => seen(shape).outline).map(([u]) => u);
    const middle = (Math.min(...places) + Math.max(...places)) / 2;
    path.segment([middle, masonryTop], [middle, masonryTop + railing.height]);
  }
  for (const height of [...railing.rails, railing.height]) path.segment([-railing.radius, masonryTop + height], [railing.radius, masonryTop + height]);
});
