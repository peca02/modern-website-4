import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { itemArrival } from "@/lib/build";
import { items, type Item, type Solid } from "@/lib/lighthouse/rooms";

/**
 * The rooms' furniture as one merged geometry in world metres (lib/lighthouse/rooms.ts): every solid of every item
 * built from its kind, a box flat, a sector (a slab curved to the wall) and a cylinder with smooth curved faces in
 * steps fine enough that their curves show none. Each vertex carries its item's arrival (lib/build.ts), a number of
 * its solid's own for its shade, and its material as aItem (start, set, seed, iron), and where it lies along and across
 * its solid's grain as aGrain, so the vertex shader brings the items in from the story position and the wood's grain
 * runs along each piece. The solids overlap where they join, so no faces of their own are added there.
 */

type Attributes = { positions: number[]; normals: number[]; items: number[]; grains: number[] };
type Grain = (p: Vector3) => readonly [along: number, across: number];

/** Curved faces take a step no longer than this (radians), and a cylinder no fewer than 16 sides. */
const curveStep = (1.5 * Math.PI) / 180;
const fewestSides = 16;
const sideLength = 0.03;

function seedOf(id: number): number {
  return (Math.imul(id + 1, 2654435761) >>> 0) / 4294967296;
}

class Writer {
  private readonly out: Attributes;
  private readonly item: readonly number[];
  private readonly grain: Grain;

  constructor(out: Attributes, item: readonly number[], grain: Grain) {
    this.out = out;
    this.item = item;
    this.grain = grain;
  }

  /** A triangle wound so its geometric normal faces the way `outward` points; each corner keeps its own normal. */
  triangle(corners: readonly [Vector3, Vector3, Vector3], normals: readonly [Vector3, Vector3, Vector3], outward: Vector3): void {
    const [a, b, c] = corners;
    const face = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    if (face.lengthSq() < 1e-20) return;
    const order = face.dot(outward) >= 0 ? [0, 1, 2] : [0, 2, 1];
    for (const i of order) {
      const p = corners[i] ?? a;
      const n = normals[i] ?? outward;
      const [along, across] = this.grain(p);
      this.out.positions.push(p.x, p.y, p.z);
      this.out.normals.push(n.x, n.y, n.z);
      this.out.items.push(...this.item);
      this.out.grains.push(along, across);
    }
  }

  /** A quad a, b, c, d (in order round it) with a normal per corner; `outward` decides the winding. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, na: Vector3, nb: Vector3, nc: Vector3, nd: Vector3, outward: Vector3): void {
    this.triangle([a, b, c], [na, nb, nc], outward);
    this.triangle([a, c, d], [na, nc, nd], outward);
  }

  flat(a: Vector3, b: Vector3, c: Vector3, d: Vector3, normal: Vector3): void {
    this.quad(a, b, c, d, normal, normal, normal, normal, normal);
  }
}

/** The grain of a piece runs along its longest extent; across takes the next axis and a part of the third. */
function grainAlong(axes: readonly (readonly [Vector3, number])[]): Grain {
  const sorted = [...axes].sort((a, b) => b[1] - a[1]);
  const [first, second, third] = sorted.map(([axis]) => axis);
  return (p) => [first ? p.dot(first) : 0, (second ? p.dot(second) : 0) + 0.7 * (third ? p.dot(third) : 0)];
}

function addBox(out: Attributes, item: readonly number[], solid: Extract<Solid, { kind: "box" }>): void {
  const [cx, cy, cz] = solid.centre;
  const [sx, sy, sz] = solid.size;
  const c = Math.cos(solid.yaw);
  const s = Math.sin(solid.yaw);
  const x = new Vector3(c, 0, s);
  const y = new Vector3(0, 1, 0);
  const z = new Vector3(-s, 0, c);
  const writer = new Writer(out, item, grainAlong([[x, sx], [y, sy], [z, sz]]));
  const centre = new Vector3(cx, cy, cz);
  const axes = [x.clone().multiplyScalar(sx / 2), y.clone().multiplyScalar(sy / 2), z.clone().multiplyScalar(sz / 2)] as const;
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

function addSector(out: Attributes, item: readonly number[], solid: Extract<Solid, { kind: "sector" }>): void {
  const [r0, r1] = solid.radii;
  const [a0, a1] = solid.angles;
  const [y0, y1] = solid.heights;
  const middle = (r0 + r1) / 2;
  const segments = Math.max(2, Math.ceil((a1 - a0) / curveStep));
  const point = (r: number, a: number, y: number) => new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  const radial = (a: number) => new Vector3(Math.cos(a), 0, Math.sin(a));
  const up = new Vector3(0, 1, 0);
  const down = new Vector3(0, -1, 0);
  // Along the arc on its middle radius, unwrapped into the solid's own angles; across it, the radius and a part of
  // the height.
  const unwrapped = new Writer(out, item, (p) => {
    let a = Math.atan2(p.z, p.x);
    while (a < a0 - 1e-6) a += 2 * Math.PI;
    while (a > a1 + 1e-6) a -= 2 * Math.PI;
    return [middle * a, Math.hypot(p.x, p.z) + 0.7 * p.y];
  });
  for (let k = 0; k < segments; k += 1) {
    const from = a0 + ((a1 - a0) * k) / segments;
    const to = a0 + ((a1 - a0) * (k + 1)) / segments;
    const mid = radial((from + to) / 2);
    const outer = [radial(from), radial(to)] as const;
    const inner = [radial(from).negate(), radial(to).negate()] as const;
    unwrapped.quad(point(r1, from, y0), point(r1, to, y0), point(r1, to, y1), point(r1, from, y1), outer[0], outer[1], outer[1], outer[0], mid);
    unwrapped.quad(point(r0, from, y0), point(r0, from, y1), point(r0, to, y1), point(r0, to, y0), inner[0], inner[0], inner[1], inner[1], mid.clone().negate());
    unwrapped.flat(point(r0, from, y1), point(r1, from, y1), point(r1, to, y1), point(r0, to, y1), up);
    unwrapped.flat(point(r0, from, y0), point(r0, to, y0), point(r1, to, y0), point(r1, from, y0), down);
  }
  const startFace = new Vector3(Math.sin(a0), 0, -Math.cos(a0));
  const endFace = new Vector3(-Math.sin(a1), 0, Math.cos(a1));
  unwrapped.flat(point(r0, a0, y0), point(r1, a0, y0), point(r1, a0, y1), point(r0, a0, y1), startFace);
  unwrapped.flat(point(r0, a1, y0), point(r0, a1, y1), point(r1, a1, y1), point(r1, a1, y0), endFace);
}

function addCylinder(out: Attributes, item: readonly number[], solid: Extract<Solid, { kind: "cylinder" }>): void {
  const from = new Vector3(...solid.from);
  const to = new Vector3(...solid.to);
  const axis = to.clone().sub(from);
  axis.normalize();
  const seed = Math.abs(axis.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = new Vector3().crossVectors(axis, seed).normalize();
  const v = new Vector3().crossVectors(axis, u);
  // Staves and turned wood alike: the grain runs along the axis.
  const writer = new Writer(out, item, (p) => {
    const d = p.clone().sub(from);
    return [d.dot(axis), d.dot(u) + 0.7 * d.dot(v)];
  });
  const sides = Math.max(fewestSides, Math.min(64, Math.ceil((2 * Math.PI * solid.radius) / sideLength)));
  const direction = (k: number) => {
    const a = (2 * Math.PI * k) / sides;
    return u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
  };
  const rim = (end: Vector3, k: number) => end.clone().addScaledVector(direction(k), solid.radius);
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

function addItem(out: Attributes, item: Item): void {
  const [start, set] = itemArrival[item.id] ?? [0, 0];
  item.solids.forEach((solid, index) => {
    const data = [start, set, seedOf(item.id * 32 + index), solid.material === "iron" ? 1 : 0];
    if (solid.kind === "box") addBox(out, data, solid);
    else if (solid.kind === "sector") addSector(out, data, solid);
    else addCylinder(out, data, solid);
  });
}

export function createFurniture(): BufferGeometry {
  const out: Attributes = { positions: [], normals: [], items: [], grains: [] };
  for (const item of items) addItem(out, item);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(out.positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(out.normals, 3));
  geometry.setAttribute("aItem", new Float32BufferAttribute(out.items, 4));
  geometry.setAttribute("aGrain", new Float32BufferAttribute(out.grains, 2));
  geometry.computeBoundingSphere();
  return geometry;
}
