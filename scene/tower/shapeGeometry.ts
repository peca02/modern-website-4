import { ShapeUtils, Vector2, Vector3 } from "three";
import type { Box, Cylinder, Prism, ProfilePoint, Revolved, Sector, Slab, Sphere } from "@/lib/lighthouse/solids";

/**
 * Triangles for the model's solids (lib/lighthouse/solids.ts), shared by the rooms' furniture and the top: a box
 * flat; a sector, a cylinder, a sphere and a revolved profile with smooth curved faces in steps fine enough that
 * their curves show none; a slab and a prism extruded from their outlines. Every triangle is wound so its geometric
 * normal faces outward (parts drawn from both sides need it: three tells front from back by the winding). Where an outline or a
 * profile bends gently its faces share a normal; at a corner each keeps its own. The writer hands every corner to
 * `emit`, which stores it with whatever the caller's geometry carries.
 */

export type Emit = (position: Vector3, normal: Vector3) => void;

/** Curved faces take a step no longer than this (radians), and a cylinder no fewer than 16 sides. */
const curveStep = (1.5 * Math.PI) / 180;
const fewestSides = 16;
const sideLength = 0.03;
/** A turned surface keeps its chord within this of its arc (metres); its profile drops points this close to the line through their neighbours. */
const sagitta = 0.001;
const straight = 0.0003;
/** Outline edges meeting at less than this angle share their normal at the corner. */
const smoothBend = (35 * Math.PI) / 180;
const fullTurn = 2 * Math.PI - 1e-9;
const edgeA = new Vector3();
const edgeB = new Vector3();

export class ShapeWriter {
  private readonly emit: Emit;

  constructor(emit: Emit) {
    this.emit = emit;
  }

  /** A triangle wound so its geometric normal faces the way `outward` points; each corner keeps its own normal. */
  triangle(corners: readonly [Vector3, Vector3, Vector3], normals: readonly [Vector3, Vector3, Vector3], outward: Vector3): void {
    const [a, b, c] = corners;
    const face = edgeA.subVectors(b, a).cross(edgeB.subVectors(c, a));
    if (face.lengthSq() < 1e-20) return;
    const order = face.dot(outward) >= 0 ? [0, 1, 2] : [0, 2, 1];
    for (const i of order) this.emit(corners[i] ?? a, normals[i] ?? outward);
  }

  /** A quad a, b, c, d (in order round it) with a normal per corner; `outward` decides the winding. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, na: Vector3, nb: Vector3, nc: Vector3, nd: Vector3, outward: Vector3): void {
    this.triangle([a, b, c], [na, nb, nc], outward);
    this.triangle([a, c, d], [na, nc, nd], outward);
  }

  flat(a: Vector3, b: Vector3, c: Vector3, d: Vector3, normal: Vector3): void {
    this.quad(a, b, c, d, normal, normal, normal, normal, normal);
  }

  /** A flat polygon, triangulated, facing `normal`; `at` places its 2D points. */
  polygon(outline: readonly ProfilePoint[], at: (p: ProfilePoint) => Vector3, normal: Vector3): void {
    const points = outline.map((p) => at(p));
    for (const [i, j, k] of ShapeUtils.triangulateShape(outline.map(([u, v]) => new Vector2(u, v)), [])) {
      const a = points[i ?? 0];
      const b = points[j ?? 0];
      const c = points[k ?? 0];
      if (a && b && c) this.triangle([a, b, c], [normal, normal, normal], normal);
    }
  }
}

function signedArea(outline: readonly ProfilePoint[]): number {
  let area = 0;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length] ?? a;
    area += a[0] * b[1] - b[0] * a[1];
  });
  return area / 2;
}

/**
 * The outward normals of a closed outline's edges in its own (u, v) plane, and at each edge's two ends the normal its
 * faces take there: shared with the neighbouring edge where the outline bends gently, the edge's own at a corner.
 */
export function outlineNormals(outline: readonly ProfilePoint[]): { edge: Vector2; start: Vector2; end: Vector2 }[] {
  const sign = signedArea(outline) >= 0 ? 1 : -1;
  const count = outline.length;
  const edges = outline.map((a, i) => {
    const b = outline[(i + 1) % count] ?? a;
    const n = new Vector2(b[1] - a[1], a[0] - b[0]).multiplyScalar(sign);
    return n.lengthSq() > 0 ? n.normalize() : n;
  });
  const at = (i: number, other: number) => {
    const own = edges[i] ?? new Vector2();
    const next = edges[(other + count) % count] ?? own;
    if (next.lengthSq() === 0 || own.angleTo(next) > smoothBend) return own.clone();
    return own.clone().add(next).normalize();
  };
  return edges.map((edge, i) => ({ edge, start: at(i, i - 1), end: at(i, i + 1) }));
}

export function addBox(writer: ShapeWriter, box: Box): void {
  const [cx, cy, cz] = box.centre;
  const [sx, sy, sz] = box.size;
  const c = Math.cos(box.yaw);
  const s = Math.sin(box.yaw);
  const centre = new Vector3(cx, cy, cz);
  const axes = [new Vector3(c, 0, s).multiplyScalar(sx / 2), new Vector3(0, sy / 2, 0), new Vector3(-s, 0, c).multiplyScalar(sz / 2)] as const;
  for (let w = 0; w < 3; w += 1) {
    const normal = axes[w];
    const across = axes[(w + 1) % 3];
    const up = axes[(w + 2) % 3];
    if (!normal || !across || !up) continue;
    for (const sign of [-1, 1]) {
      const face = centre.clone().addScaledVector(normal, sign);
      const corner = (du: number, dv: number) => face.clone().addScaledVector(across, du).addScaledVector(up, dv);
      writer.flat(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), normal.clone().normalize().multiplyScalar(sign));
    }
  }
}

export function addSector(writer: ShapeWriter, sector: Sector): void {
  const [r0, r1] = sector.radii;
  const [a0, a1] = sector.angles;
  const [y0, y1] = sector.heights;
  const segments = Math.max(2, Math.ceil((a1 - a0) / curveStep));
  const point = (r: number, a: number, y: number) => new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  const radial = (a: number) => new Vector3(Math.cos(a), 0, Math.sin(a));
  const up = new Vector3(0, 1, 0);
  const down = new Vector3(0, -1, 0);
  for (let k = 0; k < segments; k += 1) {
    const from = a0 + ((a1 - a0) * k) / segments;
    const to = a0 + ((a1 - a0) * (k + 1)) / segments;
    const mid = radial((from + to) / 2);
    const outer = [radial(from), radial(to)] as const;
    const inner = [radial(from).negate(), radial(to).negate()] as const;
    writer.quad(point(r1, from, y0), point(r1, to, y0), point(r1, to, y1), point(r1, from, y1), outer[0], outer[1], outer[1], outer[0], mid);
    if (r0 > 0) writer.quad(point(r0, from, y0), point(r0, from, y1), point(r0, to, y1), point(r0, to, y0), inner[0], inner[0], inner[1], inner[1], mid.clone().negate());
    writer.flat(point(r0, from, y1), point(r1, from, y1), point(r1, to, y1), point(r0, to, y1), up);
    writer.flat(point(r0, from, y0), point(r0, to, y0), point(r1, to, y0), point(r1, from, y0), down);
  }
  if (a1 - a0 >= fullTurn) return;
  const startFace = new Vector3(Math.sin(a0), 0, -Math.cos(a0));
  const endFace = new Vector3(-Math.sin(a1), 0, Math.cos(a1));
  writer.flat(point(r0, a0, y0), point(r1, a0, y0), point(r1, a0, y1), point(r0, a0, y1), startFace);
  writer.flat(point(r0, a1, y0), point(r0, a1, y1), point(r1, a1, y1), point(r1, a1, y0), endFace);
}

export function addCylinder(writer: ShapeWriter, cylinder: Cylinder): void {
  const from = new Vector3(...cylinder.from);
  const to = new Vector3(...cylinder.to);
  const axis = to.clone().sub(from).normalize();
  const seed = Math.abs(axis.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = new Vector3().crossVectors(axis, seed).normalize();
  const v = new Vector3().crossVectors(axis, u);
  const sides = Math.max(fewestSides, Math.min(64, Math.ceil((2 * Math.PI * cylinder.radius) / sideLength)));
  const direction = (k: number) => {
    const a = (2 * Math.PI * k) / sides;
    return u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
  };
  const rim = (end: Vector3, k: number) => end.clone().addScaledVector(direction(k), cylinder.radius);
  const back = axis.clone().negate();
  for (let k = 0; k < sides; k += 1) {
    const n0 = direction(k);
    const n1 = direction(k + 1);
    const mid = n0.clone().add(n1).normalize();
    writer.quad(rim(from, k), rim(from, k + 1), rim(to, k + 1), rim(to, k), n0, n1, n1, n0, mid);
    writer.triangle([to, rim(to, k), rim(to, k + 1)], [axis, axis, axis], axis);
    writer.triangle([from, rim(from, k + 1), rim(from, k)], [back, back, back], back);
  }
}

/** A ball in rings of latitude and longitude, as many round as a cylinder of its radius has sides; its normals point from its centre. */
export function addSphere(writer: ShapeWriter, sphere: Sphere): void {
  const centre = new Vector3(...sphere.centre);
  const around = Math.max(fewestSides, Math.min(64, Math.ceil((2 * Math.PI * sphere.radius) / sideLength)));
  const rings = Math.ceil(around / 2);
  const normal = (i: number, k: number) => {
    const latitude = Math.PI * (i / rings - 0.5);
    const longitude = (2 * Math.PI * k) / around;
    return new Vector3(Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), Math.cos(latitude) * Math.sin(longitude));
  };
  const at = (n: Vector3) => centre.clone().addScaledVector(n, sphere.radius);
  for (let i = 0; i < rings; i += 1) {
    for (let k = 0; k < around; k += 1) {
      const n00 = normal(i, k);
      const n01 = normal(i, k + 1);
      const n11 = normal(i + 1, k + 1);
      const n10 = normal(i + 1, k);
      const mid = n00.clone().add(n01).add(n11).add(n10).normalize();
      writer.quad(at(n00), at(n01), at(n11), at(n10), n00, n01, n11, n10, mid);
    }
  }
}

/** A closed outline without the points that lie within `straight` of the line through their neighbours. */
export function simplified(outline: readonly ProfilePoint[]): ProfilePoint[] {
  const kept = [...outline];
  for (let i = 0; i < kept.length && kept.length > 3; ) {
    const a = kept[(i + kept.length - 1) % kept.length];
    const p = kept[i];
    const b = kept[(i + 1) % kept.length];
    if (!a || !p || !b) break;
    const du = b[0] - a[0];
    const dv = b[1] - a[1];
    const length = Math.hypot(du, dv);
    const t = ((p[0] - a[0]) * du + (p[1] - a[1]) * dv) / (length * length || 1);
    const off = length > 0 ? Math.abs((p[0] - a[0]) * dv - (p[1] - a[1]) * du) / length : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (off < straight && t > 0 && t < 1) kept.splice(i, 1);
    else i += 1;
  }
  return kept;
}

/** The angle a profile reaching `reach` from its axis turns in one step: its chord within `sagitta` of the arc, and no step longer than twice curveStep. */
export function turnStep(reach: number): number {
  return Math.min(2 * curveStep, Math.max(curveStep / 3, 2 * Math.sqrt((2 * sagitta) / Math.max(reach, 1e-3))));
}

/** A profile turned round the vertical axis: a strip per profile edge, and its two ends where it turns less than a turn. */
export function addRevolved(writer: ShapeWriter, revolved: Revolved): void {
  const profile = simplified(revolved.profile);
  const [a0, a1] = revolved.angles;
  const reach = Math.max(...profile.map((p) => p[0]));
  const step = turnStep(reach);
  const segments = Math.max(1, Math.ceil((a1 - a0) / step));
  const turns = Array.from({ length: segments + 1 }, (_, k) => {
    const a = a0 + ((a1 - a0) * k) / segments;
    return [Math.cos(a), Math.sin(a)] as const;
  });
  // Every profile point and normal at every step, computed once and shared by the quads that meet there.
  const points = profile.map((p) => turns.map(([c, s]) => new Vector3(c * p[0], p[1], s * p[0])));
  const turned = (n: Vector2) => turns.map(([c, s]) => new Vector3(c * n.x, n.y, s * n.x).normalize());
  const normals = outlineNormals(profile);
  const middle = new Vector3();
  profile.forEach((a, i) => {
    const next = (i + 1) % profile.length;
    const b = profile[next] ?? a;
    const n = normals[i];
    const pa = points[i];
    const pb = points[next];
    if (!n || !pa || !pb || (a[0] <= 0 && b[0] <= 0)) return;
    const start = turned(n.start);
    const end = turned(n.end);
    for (let k = 0; k < segments; k += 1) {
      const [c0, s0] = turns[k] ?? [1, 0];
      const [c1, s1] = turns[k + 1] ?? [1, 0];
      middle.set((c0 + c1) * n.edge.x, 2 * n.edge.y, (s0 + s1) * n.edge.x);
      const [qa, qb, qc, qd] = [pa[k], pa[k + 1], pb[k + 1], pb[k]];
      const [na, nb, nc, nd] = [start[k], start[k + 1], end[k + 1], end[k]];
      if (qa && qb && qc && qd && na && nb && nc && nd) writer.quad(qa, qb, qc, qd, na, nb, nc, nd, middle);
    }
  });
  if (a1 - a0 >= fullTurn) return;
  const point = (p: ProfilePoint, a: number) => new Vector3(Math.cos(a) * p[0], p[1], Math.sin(a) * p[0]);
  writer.polygon(profile, (p) => point(p, a0), new Vector3(Math.sin(a0), 0, -Math.cos(a0)));
  writer.polygon(profile, (p) => point(p, a1), new Vector3(-Math.sin(a1), 0, Math.cos(a1)));
}

/** An outline in a vertical half-plane, extruded across it: its two faces and a strip round its edge. */
export function addSlab(writer: ShapeWriter, slab: Slab): void {
  const along = new Vector3(Math.cos(slab.angle), 0, Math.sin(slab.angle));
  const across = new Vector3(-Math.sin(slab.angle), 0, Math.cos(slab.angle));
  const point = (p: ProfilePoint, side: number) =>
    along.clone().multiplyScalar(p[0]).add(new Vector3(0, p[1], 0)).addScaledVector(across, (side * slab.thickness) / 2);
  const inPlane = (n: Vector2) => along.clone().multiplyScalar(n.x).add(new Vector3(0, n.y, 0)).normalize();
  for (const side of [-1, 1]) writer.polygon(slab.outline, (p) => point(p, side), across.clone().multiplyScalar(side));
  const normals = outlineNormals(slab.outline);
  slab.outline.forEach((a, i) => {
    const b = slab.outline[(i + 1) % slab.outline.length] ?? a;
    const n = normals[i];
    if (!n) return;
    writer.quad(point(a, -1), point(b, -1), point(b, 1), point(a, 1), inPlane(n.start), inPlane(n.end), inPlane(n.end), inPlane(n.start), inPlane(n.edge));
  });
}

/** An outline in plan between two heights: its top and bottom and a strip round its edge. */
export function addPrism(writer: ShapeWriter, prism: Prism): void {
  const [y0, y1] = prism.heights;
  const point = (p: ProfilePoint, y: number) => new Vector3(p[0], y, p[1]);
  writer.polygon(prism.outline, (p) => point(p, y1), new Vector3(0, 1, 0));
  writer.polygon(prism.outline, (p) => point(p, y0), new Vector3(0, -1, 0));
  const inPlan = (n: Vector2) => new Vector3(n.x, 0, n.y).normalize();
  const normals = outlineNormals(prism.outline);
  prism.outline.forEach((a, i) => {
    const b = prism.outline[(i + 1) % prism.outline.length] ?? a;
    const n = normals[i];
    if (!n) return;
    writer.quad(point(a, y0), point(b, y0), point(b, y1), point(a, y1), inPlan(n.start), inPlan(n.end), inPlan(n.end), inPlan(n.start), inPlan(n.edge));
  });
}
