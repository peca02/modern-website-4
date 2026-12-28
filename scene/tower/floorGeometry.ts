import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from "three";
import { boardArrival } from "@/lib/build";
import { boards, type Board } from "@/lib/lighthouse/rooms";

/**
 * The floors' boards as one merged geometry in world metres (lib/lighthouse/rooms.ts): each board's plan outline
 * extruded from its bottom to its top, flat-shaded, every face wound toward its normal (the boards are drawn from
 * both sides, and three tells front from back by the winding). Each vertex carries its board's arrival (lib/build.ts)
 * and a number of its own for its shade and grain as aBoard (start, set, seed), so the vertex shader lays the boards
 * from the story position.
 */

type Attributes = { positions: number[]; normals: number[]; boards: number[] };

/** A number in [0, 1) of its own for each board: its shade and where its grain starts. */
function seedOf(id: number): number {
  return (Math.imul(id + 1, 2654435761) >>> 0) / 4294967296;
}

function triangle(out: Attributes, a: Vector3, b: Vector3, c: Vector3, outward: Vector3, board: readonly number[]): void {
  const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
  if (normal.lengthSq() < 1e-20) return;
  normal.normalize();
  const corners = normal.dot(outward) >= 0 ? [a, b, c] : [a, c, b];
  if (normal.dot(outward) < 0) normal.negate();
  for (const p of corners) {
    out.positions.push(p.x, p.y, p.z);
    out.normals.push(normal.x, normal.y, normal.z);
    out.boards.push(...board);
  }
}

function addBoard(out: Attributes, board: Board): void {
  const arrival = boardArrival[board.id] ?? [0, 0];
  const data = [arrival[0], arrival[1], seedOf(board.id)];
  const outline = board.outline.map(([x, z]) => new Vector2(x, z));
  const at = (i: number, y: number) => {
    const p = board.outline[i] ?? [0, 0];
    return new Vector3(p[0], y, p[1]);
  };
  const up = new Vector3(0, 1, 0);
  const down = new Vector3(0, -1, 0);
  for (const [i, j, k] of ShapeUtils.triangulateShape(outline, [])) {
    if (i === undefined || j === undefined || k === undefined) continue;
    triangle(out, at(i, board.top), at(j, board.top), at(k, board.top), up, data);
    triangle(out, at(i, board.bottom), at(j, board.bottom), at(k, board.bottom), down, data);
  }
  // The outline has positive area in (x, z), so each edge's outward normal is its direction turned to (dz, −dx).
  const count = board.outline.length;
  for (let i = 0; i < count; i += 1) {
    const a = board.outline[i];
    const b = board.outline[(i + 1) % count];
    if (!a || !b) continue;
    const outward = new Vector3(b[1] - a[1], 0, a[0] - b[0]);
    if (outward.lengthSq() < 1e-14) continue;
    const a0 = at(i, board.bottom);
    const b0 = at((i + 1) % count, board.bottom);
    const b1 = at((i + 1) % count, board.top);
    const a1 = at(i, board.top);
    triangle(out, a0, b0, b1, outward, data);
    triangle(out, a0, b1, a1, outward, data);
  }
}

export function createFloors(): BufferGeometry {
  const out: Attributes = { positions: [], normals: [], boards: [] };
  for (const board of boards) addBoard(out, board);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(out.positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(out.normals, 3));
  geometry.setAttribute("aBoard", new Float32BufferAttribute(out.boards, 3));
  geometry.setAttribute("aSpan", geometry.getAttribute("aBoard"));
  geometry.computeBoundingSphere();
  return geometry;
}
