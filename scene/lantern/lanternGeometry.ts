import { BufferGeometry, Float32BufferAttribute } from "three";
import { lanternArrival } from "@/lib/build";
import { lanternParts, type LanternPart, type MasonryShare } from "@/lib/lighthouse/lantern";
import type { Shape } from "@/lib/lighthouse/solids";
import { addBox, addCylinder, addPrism, addRevolved, addSector, addSlab, addSphere, ShapeWriter } from "@/scene/tower/shapeGeometry";

/**
 * The top of the tower as merged geometries in world metres (lib/lighthouse/lantern.ts), one per family of material:
 * the granite (the deck and the gallery's cornice), the metal (the bronze frame, railing, ribs and rollers, the copper
 * dome and ventilator, the brass clockwork and lamp, the pedestal's iron), the glazing's glass and the lamp's chimney,
 * which is drawn apart from the glazing so the lens's glass can come between them (scene/lantern/topMaterials.ts
 * glassRenderOrder). The lens's bronze frame is a geometry of its own (createLensFrame), since it turns with the lens
 * (scene/lantern/Lens.tsx). Every shape is built from its kind by scene/tower/shapeGeometry.ts. Each vertex
 * carries its part's arrival (lib/build.ts lanternArrival) and a number of its own as aPart (start, set, seed, and in
 * the fourth place the metal's index, the granite's joint bits or the glass's noRing); the granite also carries its
 * share (aShareAngles: the cosine and sine of its radial joints' angles; aShareSpan: its radii and heights), from which
 * its joints are drawn, as the stones' are.
 */

/** The metals' indices in aPart.w (scene/lantern/metal.ts). */
export const metalIndex = { bronze: 0, copper: 1, brass: 2, iron: 3 } as const;

/** The glazing's and the chimney's aPart.w: a thin slab of glass, no ring of the lens (whose glass carries the ring's id, scene/lantern/lensGeometry.ts). */
export const noRing = -1;

/** The granite's joint bits in aPart.w: which lines of its share are joints with other stone. */
export const jointBits = { inner: 1, outer: 2, sides: 4, bottom: 8, top: 16 } as const;

type Family = { positions: number[]; normals: number[]; parts: number[]; angles: number[]; spans: number[] };

export function seedOf(id: number): number {
  return (Math.imul(id + 1, 2654435761) >>> 0) / 4294967296;
}

function bitsOf(share: MasonryShare | undefined): number {
  if (!share) return 0;
  const { joints } = share;
  return (
    (joints.inner ? jointBits.inner : 0) |
    (joints.outer ? jointBits.outer : 0) |
    (joints.sides && share.angles ? jointBits.sides : 0) |
    (joints.bottom ? jointBits.bottom : 0) |
    (joints.top ? jointBits.top : 0)
  );
}

function addShape(writer: ShapeWriter, shape: Shape): void {
  if (shape.kind === "box") addBox(writer, shape);
  else if (shape.kind === "sector") addSector(writer, shape);
  else if (shape.kind === "cylinder") addCylinder(writer, shape);
  else if (shape.kind === "revolved") addRevolved(writer, shape);
  else if (shape.kind === "slab") addSlab(writer, shape);
  else if (shape.kind === "sphere") addSphere(writer, shape);
  else addPrism(writer, shape);
}

function addPart(family: Family, part: LanternPart): void {
  const [start, set] = lanternArrival[part.id] ?? [0, 0];
  const fourth = part.material === "granite" ? bitsOf(part.share) : part.material === "glass" ? noRing : metalIndex[part.material];
  const data = [start, set, seedOf(part.id), fourth];
  const share = part.share;
  const [a0, a1] = share?.angles ?? [0, 0];
  const angles = [Math.cos(a0), Math.sin(a0), Math.cos(a1), Math.sin(a1)];
  const span = share ? [share.radii[0], share.radii[1], share.heights[0], share.heights[1]] : [0, 0, 0, 0];
  const [d0 = 0, d1 = 0, d2 = 0, d3 = 0] = data;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0] = angles;
  const [s0 = 0, s1 = 0, s2 = 0, s3 = 0] = span;
  const writer = new ShapeWriter((p, n) => {
    family.positions.push(p.x, p.y, p.z);
    family.normals.push(n.x, n.y, n.z);
    family.parts.push(d0, d1, d2, d3);
    if (!share) return;
    family.angles.push(g0, g1, g2, g3);
    family.spans.push(s0, s1, s2, s3);
  });
  for (const shape of part.shapes) addShape(writer, shape);
}

function geometryOf(family: Family, withShare: boolean): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(family.positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(family.normals, 3));
  geometry.setAttribute("aPart", new Float32BufferAttribute(family.parts, 4));
  geometry.setAttribute("aSpan", geometry.getAttribute("aPart"));
  if (withShare) {
    geometry.setAttribute("aShareAngles", new Float32BufferAttribute(family.angles, 4));
    geometry.setAttribute("aShareSpan", new Float32BufferAttribute(family.spans, 4));
  }
  geometry.computeBoundingSphere();
  return geometry;
}

export type LanternGeometry = { readonly granite: BufferGeometry; readonly metal: BufferGeometry; readonly glazing: BufferGeometry; readonly chimney: BufferGeometry };

const emptyFamily = (): Family => ({ positions: [], normals: [], parts: [], angles: [], spans: [] });

/** Every part of the top but the lens's frame. */
export function createLantern(): LanternGeometry {
  const granite = emptyFamily();
  const metal = emptyFamily();
  const glazing = emptyFamily();
  const chimney = emptyFamily();
  for (const part of lanternParts) {
    if (part.group === "lens") continue;
    addPart(part.material === "granite" ? granite : part.material !== "glass" ? metal : part.group === "lamp" ? chimney : glazing, part);
  }
  return { granite: geometryOf(granite, true), metal: geometryOf(metal, false), glazing: geometryOf(glazing, false), chimney: geometryOf(chimney, false) };
}

/** The lens's bronze frame: its base ring, astragals and crown ring. */
export function createLensFrame(): BufferGeometry {
  const frame = emptyFamily();
  for (const part of lanternParts) if (part.group === "lens") addPart(frame, part);
  return geometryOf(frame, false);
}

/** The highest point of a shape (for a cylinder, an upper bound). */
function topOf(shape: Shape): number {
  if (shape.kind === "box") return shape.centre[1] + shape.size[1] / 2;
  if (shape.kind === "sector" || shape.kind === "prism") return shape.heights[1];
  if (shape.kind === "cylinder") return Math.max(shape.from[1], shape.to[1]) + shape.radius;
  if (shape.kind === "revolved") return Math.max(...shape.profile.map((p) => p[1]));
  if (shape.kind === "sphere") return shape.centre[1] + shape.radius;
  return Math.max(...shape.outline.map((p) => p[1]));
}

/** Where the top starts in the story, and its highest point (the finial), which the sun's shadow map must reach. */
export const lanternExtent = {
  start: Math.min(...lanternArrival.map(([start]) => start)),
  top: Math.max(...lanternParts.flatMap((part) => part.shapes.map(topOf))),
} as const;
