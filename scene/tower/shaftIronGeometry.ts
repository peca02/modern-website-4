import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, Vector3 } from "three";
import { beamArrival, treadArrival, tubeArrival } from "@/lib/build";
import { beams, deck, floorBuild, pitchLine, stair, storeys, treads, weightTube } from "@/lib/lighthouse/interior";
import { bore, courses, solidTop } from "@/lib/lighthouse/tower";
import { Builder } from "@/scene/tower/geometryBuilder";

/**
 * The shaft's cast iron as one merged geometry in world metres (lib/lighthouse/interior.ts): every stair tread with
 * its rib, baluster and length of handrail, every floor's beams, and the weight tube a storey at a time with the
 * collar its floor's beams meet. Each vertex carries its part's arrival (lib/build.ts) as aIron (start, set), so the
 * vertex shader brings the parts in from the story position. Where iron meets stone it runs on into the wall, so no
 * face of it lies on a face of the stone.
 */

/** How far a tread's tail and a beam's end run on into the wall, metres. */
const treadTail = 0.15;
const beamTail = 0.3;
/** The handrail's bar (across, high), its radius just inside the treads' open edge, and the balusters' bar. */
const rail = { width: 0.05, height: 0.04, radius: stair.inner + 0.04 } as const;
const baluster = 0.022;
const ribThickness = 0.025;
const plateSegments = 3;
const railSegments = 3;
/** The beams' flanges and web; the I stands on the course's top, lifted clear of it by a hair. */
const flangeThickness = 0.014;
const webThickness = 0.012;
const lift = 0.003;
const tubeSegments = 24;
/** The tube's collar at each floor reaches a little below the beams and stays under the boards laid on them. */
const collarReach = 0.04;

function planPoint(radius: number, angle: number, y: number): Vector3 {
  return new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
}

const radialOf = (angle: number) => new Vector3(Math.cos(angle), 0, Math.sin(angle));
const tangentOf = (angle: number) => new Vector3(-Math.sin(angle), 0, Math.cos(angle));

/**
 * A flat quad with its true normal, wound so it faces the way `outward` points: the iron is drawn from both sides,
 * and three tells front from back by the winding.
 */
function face(builder: Builder, a: Vector3, b: Vector3, c: Vector3, d: Vector3, outward: Vector3): void {
  const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(d, a)).normalize();
  if (normal.dot(outward) >= 0) builder.quad(a, b, c, d, normal);
  else builder.quad(a, d, c, b, normal.negate());
}

/**
 * A bar swept round the axis from angle a0 to a1: its cross-section runs from r0 to r1 and from y0 to y1 above
 * `rise(angle)`; `caps` closes its ends.
 */
function sweep(
  builder: Builder,
  r0: number,
  r1: number,
  y0: number,
  y1: number,
  a0: number,
  a1: number,
  segments: number,
  rise: (angle: number) => number,
  caps: readonly [boolean, boolean],
): void {
  const corners = (angle: number) => {
    const base = rise(angle);
    return [planPoint(r0, angle, base + y0), planPoint(r1, angle, base + y0), planPoint(r1, angle, base + y1), planPoint(r0, angle, base + y1)];
  };
  for (let k = 0; k < segments; k += 1) {
    const from = a0 + ((a1 - a0) * k) / segments;
    const to = a0 + ((a1 - a0) * (k + 1)) / segments;
    const [p0, p1, p2, p3] = corners(from);
    const [q0, q1, q2, q3] = corners(to);
    if (!p0 || !p1 || !p2 || !p3 || !q0 || !q1 || !q2 || !q3) continue;
    const middle = (from + to) / 2;
    face(builder, p3, p2, q2, q3, new Vector3(0, 1, 0));
    face(builder, p0, q0, q1, p1, new Vector3(0, -1, 0));
    face(builder, p1, q1, q2, p2, radialOf(middle));
    face(builder, p0, p3, q3, q0, radialOf(middle).negate());
  }
  const [s0, s1, s2, s3] = corners(a0);
  const [e0, e1, e2, e3] = corners(a1);
  if (caps[0] && s0 && s1 && s2 && s3) face(builder, s0, s1, s2, s3, tangentOf(a0).negate());
  if (caps[1] && e0 && e1 && e2 && e3) face(builder, e0, e1, e2, e3, tangentOf(a1));
}

/** A straight radial bar at plan angle `angle` from r0 to r1 and y0 to y1, `width` across, its middle `offset` along the tangent. */
function radialBar(builder: Builder, angle: number, r0: number, r1: number, y0: number, y1: number, width: number, offset: number): void {
  const centre = planPoint((r0 + r1) / 2, angle, (y0 + y1) / 2).add(tangentOf(angle).multiplyScalar(offset));
  builder.box(centre, radialOf(angle).multiplyScalar((r1 - r0) / 2), new Vector3(0, (y1 - y0) / 2, 0), tangentOf(angle).multiplyScalar(width / 2));
}

/** A cylinder on the axis from y0 to y1, open-ended or closed. */
function drum(builder: Builder, radius: number, y0: number, y1: number, open: boolean): void {
  const geometry = new CylinderGeometry(radius, radius, y1 - y0, tubeSegments, 1, open);
  builder.add(geometry, new Matrix4().makeTranslation(0, (y0 + y1) / 2, 0));
}

function createTread(index: number): BufferGeometry {
  const builder = new Builder();
  const tread = treads[index];
  const flight = tread ? storeys[tread.storey]?.flight : undefined;
  if (!tread || !flight) return builder.build();
  const riser = tread.front + stair.nosing / stair.walking;
  const last = Math.abs(tread.back - flight.end) < 1e-9;
  const wall = bore + treadTail;
  // The plate, nosing and all, from the open edge into the wall.
  sweep(builder, stair.inner, wall, tread.top - stair.plate, tread.top, tread.front, tread.back, plateSegments, () => 0, [true, true]);
  // The rib under its front edge, just behind the riser line.
  radialBar(builder, riser, stair.inner + 0.01, wall, tread.top - stair.rib, tread.top - stair.plate + 0.002, ribThickness, ribThickness / 2 + 0.002);
  // The handrail over this tread, from its riser to the next, along the pitch line; its ends close the flight.
  const railTop = (angle: number) => pitchLine(flight, angle) + stair.handrail;
  sweep(builder, rail.radius - rail.width / 2, rail.radius + rail.width / 2, -rail.height, 0, riser, tread.back, railSegments, railTop, [tread.step === 1, last]);
  // A baluster from the tread up to the rail, in the middle of the going.
  const middle = (riser + tread.back) / 2;
  const foot = planPoint(rail.radius, middle, tread.top - 0.01);
  const head = planPoint(rail.radius, middle, railTop(middle) - rail.height);
  builder.beam([foot.x, foot.y, foot.z], [head.x, head.y, head.z], baluster);
  return builder.build();
}

/** Where a floor's beams sit: on the top of the course that carries them (the floor's boards come later, in Rooms). */
function beamSeat(storey: number): number {
  return courses[storeys[storey]?.floorCourse ?? -1]?.top ?? solidTop;
}

function createBeam(floor: number, angle: number): BufferGeometry {
  const builder = new Builder();
  const bottom = beamSeat(floor + 1) + lift;
  const top = bottom + floorBuild.beamDepth;
  const from = weightTube.collar - 0.01;
  const to = bore + beamTail;
  radialBar(builder, angle, from, to, top - flangeThickness, top, floorBuild.beamFlange, 0);
  radialBar(builder, angle, from, to, bottom, bottom + flangeThickness, floorBuild.beamFlange, 0);
  radialBar(builder, angle, from, to, bottom + flangeThickness - 0.001, top - flangeThickness + 0.001, webThickness, 0);
  return builder.build();
}

/** The tube's length through a storey, and above it (but under the deck) the collar its floor's beams meet. */
function createTubeLength(storey: number): BufferGeometry {
  const builder = new Builder();
  const from = storey === 0 ? weightTube.bottom + lift : beamSeat(storey);
  const above = storeys[storey + 1];
  const to = above ? beamSeat(storey + 1) : deck.underside;
  drum(builder, weightTube.outer, from, to, true);
  if (storey === 0) drum(builder, weightTube.collar, from, from + 0.06, false);
  if (above) drum(builder, weightTube.collar, to - collarReach, to + floorBuild.beamDepth + collarReach, false);
  return builder.build();
}

/** Joins the parts into one geometry, each vertex with its part's arrival. */
function merge(parts: readonly { geometry: BufferGeometry; arrival: readonly [number, number] }[]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const arrivals: number[] = [];
  for (const { geometry, arrival } of parts) {
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    for (let i = 0; i < position.count; i += 1) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      arrivals.push(arrival[0], arrival[1]);
    }
    geometry.dispose();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("aIron", new Float32BufferAttribute(arrivals, 2));
  geometry.setAttribute("aSpan", geometry.getAttribute("aIron"));
  geometry.computeBoundingSphere();
  return geometry;
}

export function createShaftIron(): BufferGeometry {
  const parts: { geometry: BufferGeometry; arrival: readonly [number, number] }[] = [];
  treads.forEach((_, index) => {
    parts.push({ geometry: createTread(index), arrival: treadArrival[index] ?? [0, 0] });
  });
  beams.forEach((angles, floor) => {
    angles.forEach((angle, i) => {
      parts.push({ geometry: createBeam(floor, angle), arrival: beamArrival[floor]?.[i] ?? [0, 0] });
    });
  });
  storeys.forEach((_, storey) => {
    parts.push({ geometry: createTubeLength(storey), arrival: tubeArrival[storey] ?? [0, 0] });
  });
  return merge(parts);
}
