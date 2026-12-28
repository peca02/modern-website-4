import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { itemArrival } from "@/lib/build";
import { items, type Item, type Solid } from "@/lib/lighthouse/rooms";
import { addBox, addCylinder, addSector, ShapeWriter } from "@/scene/tower/shapeGeometry";

/**
 * The rooms' furniture as one merged geometry in world metres (lib/lighthouse/rooms.ts): every solid of every item
 * built from its kind by scene/tower/shapeGeometry.ts, a box flat, a sector (a slab curved to the wall) and a cylinder
 * with smooth curved faces. Each vertex carries its item's arrival (lib/build.ts), a number of its solid's own for its
 * shade, and its material as aItem (start, set, seed, iron), and where it lies along and across its solid's grain as
 * aGrain, so the vertex shader brings the items in from the story position and the wood's grain runs along each piece. The solids overlap where they join, so no faces of their own are added there.
 */

type Attributes = { positions: number[]; normals: number[]; items: number[]; grains: number[] };
type Grain = (p: Vector3) => readonly [along: number, across: number];

function seedOf(id: number): number {
  return (Math.imul(id + 1, 2654435761) >>> 0) / 4294967296;
}

/** Writes a solid's corners with its item's data and where each lies along and across its grain. */
function writerFor(out: Attributes, item: readonly number[], grain: Grain): ShapeWriter {
  return new ShapeWriter((p, n) => {
    const [along, across] = grain(p);
    out.positions.push(p.x, p.y, p.z);
    out.normals.push(n.x, n.y, n.z);
    out.items.push(...item);
    out.grains.push(along, across);
  });
}

/** The grain of a piece runs along its longest extent; across takes the next axis and a part of the third. */
function grainAlong(axes: readonly (readonly [Vector3, number])[]): Grain {
  const sorted = [...axes].sort((a, b) => b[1] - a[1]);
  const [first, second, third] = sorted.map(([axis]) => axis);
  return (p) => [first ? p.dot(first) : 0, (second ? p.dot(second) : 0) + 0.7 * (third ? p.dot(third) : 0)];
}

function boxGrain(solid: Extract<Solid, { kind: "box" }>): Grain {
  const [sx, sy, sz] = solid.size;
  const c = Math.cos(solid.yaw);
  const s = Math.sin(solid.yaw);
  return grainAlong([
    [new Vector3(c, 0, s), sx],
    [new Vector3(0, 1, 0), sy],
    [new Vector3(-s, 0, c), sz],
  ]);
}

/** Along the arc on its middle radius, unwrapped into the solid's own angles; across it, the radius and a part of the height. */
function sectorGrain(solid: Extract<Solid, { kind: "sector" }>): Grain {
  const [a0, a1] = solid.angles;
  const middle = (solid.radii[0] + solid.radii[1]) / 2;
  return (p) => {
    let a = Math.atan2(p.z, p.x);
    while (a < a0 - 1e-6) a += 2 * Math.PI;
    while (a > a1 + 1e-6) a -= 2 * Math.PI;
    return [middle * a, Math.hypot(p.x, p.z) + 0.7 * p.y];
  };
}

/** Staves and turned wood alike: the grain runs along the axis. */
function cylinderGrain(solid: Extract<Solid, { kind: "cylinder" }>): Grain {
  const from = new Vector3(...solid.from);
  const axis = new Vector3(...solid.to).sub(from).normalize();
  const seed = Math.abs(axis.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = new Vector3().crossVectors(axis, seed).normalize();
  const v = new Vector3().crossVectors(axis, u);
  return (p) => {
    const d = p.clone().sub(from);
    return [d.dot(axis), d.dot(u) + 0.7 * d.dot(v)];
  };
}

function addItem(out: Attributes, item: Item): void {
  const [start, set] = itemArrival[item.id] ?? [0, 0];
  item.solids.forEach((solid, index) => {
    const data = [start, set, seedOf(item.id * 32 + index), solid.material === "iron" ? 1 : 0];
    if (solid.kind === "box") addBox(writerFor(out, data, boxGrain(solid)), solid);
    else if (solid.kind === "sector") addSector(writerFor(out, data, sectorGrain(solid)), solid);
    else addCylinder(writerFor(out, data, cylinderGrain(solid)), solid);
  });
}

export function createFurniture(): BufferGeometry {
  const out: Attributes = { positions: [], normals: [], items: [], grains: [] };
  for (const item of items) addItem(out, item);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(out.positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(out.normals, 3));
  geometry.setAttribute("aItem", new Float32BufferAttribute(out.items, 4));
  geometry.setAttribute("aSpan", geometry.getAttribute("aItem"));
  geometry.setAttribute("aGrain", new Float32BufferAttribute(out.grains, 2));
  geometry.computeBoundingSphere();
  return geometry;
}
