import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from "three";
import { ringStoneOutline, type TemplateEnds, type TemplatePoint } from "@/lib/lighthouse/tower";

/**
 * Template geometries for the instanced stones. A vertex holds a template point (lib/lighthouse/tower.ts): position
 * is (u, da, v) and aTemplate is (dr, w), w the height share of the course; the vertex shader places it from the
 * stone's instance data (towerGlsl stonePoint). Faces are flat, so each face has its own vertices, and the normal
 * attribute holds the face's normal in the stone's own frame: (along its span, up, outward). A stone with tenon −1
 * is the mirror image of its template, so it takes the mirrored geometry, whose triangles turn the other way.
 */

/** Segments of a ring stone's inner and outer arcs, and of the centre stone's rim. */
const arcSegments = 6;
const rimSegments = 48;
/** Rows up the facing stone's outer face, which follows the concave profile. */
const faceRows = 3;

/** A reference ring stone, to lay the template out flat for triangulating: arc length and width in metres. */
const referenceLength = 1.5;
const referenceWidth = 1.1;

type Builder = { positions: number[]; template: number[]; normals: number[]; indices: number[] };

function vertex(builder: Builder, point: TemplatePoint, w: number, normal: readonly [number, number, number]): number {
  builder.positions.push(point.u, point.da, point.v);
  builder.template.push(point.dr, w);
  builder.normals.push(...normal);
  return builder.positions.length / 3 - 1;
}

function flat(point: TemplatePoint): Vector2 {
  return new Vector2(point.u * referenceLength + point.da, (point.v - 0.5) * referenceWidth + point.dr);
}

function finish(builder: Builder, mirrored: boolean): BufferGeometry {
  const indices = mirrored ? builder.indices.map((_, i, all) => all[i - (i % 3) + 2 - (i % 3)] ?? 0) : builder.indices;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(builder.positions), 3));
  geometry.setAttribute("aTemplate", new BufferAttribute(new Float32Array(builder.template), 2));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(builder.normals), 3));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * A ring or facing stone with its tenon at the end of its span (or the mirror image); an end that is a jamb of an
 * opening (`plain`, in the template's terms: lib/lighthouse/tower.ts templateEnds) is a plain face instead.
 */
export function createRingStone(facing: boolean, mirrored: boolean, plain: TemplateEnds): BufferGeometry {
  const outline = ringStoneOutline(arcSegments, facing, plain);
  const builder: Builder = { positions: [], template: [], normals: [], indices: [] };
  const contour = outline.map(flat);
  const counterClockwise = !ShapeUtils.isClockWise(contour);
  const triangles = ShapeUtils.triangulateShape(contour, []);

  // Top and bottom: the outline triangulated, counter-clockwise from above for the top.
  for (const [w, up] of [
    [1, 1],
    [0, -1],
  ] as const) {
    const base = outline.map((point) => vertex(builder, point, w, [0, up, 0]));
    for (const triangle of triangles) {
      const [a, b, c] = triangle.map((i) => base[i] ?? 0);
      const [pa, pb, pc] = triangle.map((i) => contour[i] ?? new Vector2());
      if (a === undefined || b === undefined || c === undefined || !pa || !pb || !pc) continue;
      const area = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
      const ccw = area > 0;
      if (ccw === (up > 0)) builder.indices.push(a, b, c);
      else builder.indices.push(a, c, b);
    }
  }

  // Sides: a quad per outline edge, facing out of the outline; the facing stone's outer face in rows.
  for (let i = 0; i < outline.length; i += 1) {
    const from = outline[i];
    const to = outline[(i + 1) % outline.length];
    const p = contour[i];
    const q = contour[(i + 1) % contour.length];
    if (!from || !to || !p || !q) continue;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) continue;
    // Outward in the flat layout is to the right of a counter-clockwise contour.
    const sign = counterClockwise ? 1 : -1;
    const outward: [number, number, number] = [(sign * dy) / length, 0, (-sign * dx) / length];
    // Arcs are exactly radial in the stone's frame, ends exactly along it; the dovetails' sides keep their slant.
    if (from.v === to.v && from.v !== 0.5 && from.u !== to.u) outward.splice(0, 3, 0, 0, from.v > 0.5 ? 1 : -1);
    else if (from.u === to.u && from.da === to.da) outward.splice(0, 3, from.u > 0.5 ? 1 : -1, 0, 0);
    const rows = facing && from.v === 1 && to.v === 1 ? faceRows : 1;
    for (let r = 0; r < rows; r += 1) {
      const w0 = r / rows;
      const w1 = (r + 1) / rows;
      const a = vertex(builder, from, w0, outward);
      const b = vertex(builder, to, w0, outward);
      const c = vertex(builder, to, w1, outward);
      const d = vertex(builder, from, w1, outward);
      if (counterClockwise) builder.indices.push(a, b, c, a, c, d);
      else builder.indices.push(a, c, b, a, d, c);
    }
  }
  return finish(builder, mirrored);
}

/** The centre stone: a disc. Its template points carry (cos, sin) of their angle in u and da, and 0 or 1 in v. */
export function createCentreStone(): BufferGeometry {
  const builder: Builder = { positions: [], template: [], normals: [], indices: [] };
  const rim = Array.from({ length: rimSegments }, (_, k) => {
    const angle = (2 * Math.PI * k) / rimSegments;
    return { u: Math.cos(angle), da: Math.sin(angle), v: 1, dr: 0 };
  });
  const axis = { u: 1, da: 0, v: 0, dr: 0 };
  for (const [w, up] of [
    [1, 1],
    [0, -1],
  ] as const) {
    const centre = vertex(builder, axis, w, [0, up, 0]);
    const ring = rim.map((point) => vertex(builder, point, w, [0, up, 0]));
    for (let k = 0; k < rimSegments; k += 1) {
      const a = ring[k] ?? 0;
      const b = ring[(k + 1) % rimSegments] ?? 0;
      // Counter-clockwise in (x, z) faces down; the top takes the other turn.
      if (up > 0) builder.indices.push(centre, b, a);
      else builder.indices.push(centre, a, b);
    }
  }
  for (let k = 0; k < rimSegments; k += 1) {
    const from = rim[k];
    const to = rim[(k + 1) % rimSegments];
    if (!from || !to) continue;
    // The side's normal is radial: in the stone's own frame it points outward.
    const a = vertex(builder, from, 0, [0, 0, 1]);
    const b = vertex(builder, to, 0, [0, 0, 1]);
    const c = vertex(builder, to, 1, [0, 0, 1]);
    const d = vertex(builder, from, 1, [0, 0, 1]);
    builder.indices.push(a, c, b, a, d, c);
  }
  return finish(builder, false);
}
