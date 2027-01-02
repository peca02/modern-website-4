import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from "three";
import { reefHeight, reefStrike, type Gradient } from "@/lib/lighthouse/reef";

/**
 * The reef's surface: a flat grid turned to the strike, so ridges and bedding run along its rows, which the
 * vertex shader lifts to reefHeight (the GLSL twin in lib/lighthouse/reef.ts) with normals from its analytic
 * gradient. The grid is fine enough that the silhouette shows no polygon steps at 1440 px. A coarse grid of
 * heights in JavaScript decides where rock is drawn and how much of the sky its own ridges hide (occlusion).
 */

/** Spacing of the drawn grid in metres. */
const spacing = 0.15;
/** Spacing of the coarse grid of heights. */
const coarse = 0.5;
/** The surface ends below this height, under the lowest troughs at low water. */
const floor = -4;
/** Rock stands above the floor only within these bounds along and across the strike (metres). */
const along = [-39, 35] as const;
const across = [-26, 25] as const;

/** Horizon search for the occlusion: grid directions and steps in coarse cells, reaching 6 m. */
const directions = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;
const reach = [1, 2, 3, 5, 8, 12] as const;

const strikeX = Math.cos(reefStrike);
const strikeZ = Math.sin(reefStrike);

/** World x and z of a point given along (u) and across (v) the strike. */
function worldX(u: number, v: number): number {
  return u * strikeX - v * strikeZ;
}
function worldZ(u: number, v: number): number {
  return u * strikeZ + v * strikeX;
}

const cornersAlongAcross: readonly (readonly [u: number, v: number])[] = [
  [along[0], across[0]],
  [along[1], across[0]],
  [along[1], across[1]],
  [along[0], across[1]],
];

/** The corners (x, z) of the rectangle in which rock is drawn, in world metres. */
export const reefCorners: readonly (readonly [x: number, z: number])[] = cornersAlongAcross.map(([u, v]) => [worldX(u, v), worldZ(u, v)] as const);

/**
 * The height of the drawn surface at (x, z): the reef's height at the grid's nodes, interpolated across the triangle
 * of the cell that holds the point, as the GPU draws it. Edges that must meet the reef without a seam (the bed's
 * wall) take their heights from here.
 */
export function reefMeshHeight(x: number, z: number): number {
  const gi = (x * strikeX + z * strikeZ - along[0]) / spacing;
  const gj = (-x * strikeZ + z * strikeX - across[0]) / spacing;
  const i = Math.floor(gi);
  const j = Math.floor(gj);
  const fu = gi - i;
  const fv = gj - j;
  const node = (a: number, b: number) => {
    const u = along[0] + (i + a) * spacing;
    const v = across[0] + (j + b) * spacing;
    return reefHeight(worldX(u, v), worldZ(u, v));
  };
  if ((i + j) % 2 === 0) {
    // Diagonal from (0, 0) to (1, 1): triangles (a, d, e) and (a, e, b).
    if (fv >= fu) return node(0, 0) + fu * (node(1, 1) - node(0, 1)) + fv * (node(0, 1) - node(0, 0));
    return node(0, 0) + fu * (node(1, 0) - node(0, 0)) + fv * (node(1, 1) - node(1, 0));
  }
  // Diagonal from (0, 1) to (1, 0): triangles (a, d, b) and (b, d, e).
  if (fu + fv <= 1) return node(0, 0) + fu * (node(1, 0) - node(0, 0)) + fv * (node(0, 1) - node(0, 0));
  return node(1, 1) + (1 - fu) * (node(0, 1) - node(1, 1)) + (1 - fv) * (node(1, 0) - node(1, 1));
}

type CoarseGrid = { columns: number; rows: number; height: Float32Array; occlusion: Float32Array };

/** Heights on the coarse grid and, from them, the share of the sky each node sees past the rock around it. */
function coarseGrid(): CoarseGrid {
  const columns = Math.round((along[1] - along[0]) / coarse) + 1;
  const rows = Math.round((across[1] - across[0]) / coarse) + 1;
  const height = new Float32Array(columns * rows);
  const slopeU = new Float32Array(columns * rows);
  const slopeV = new Float32Array(columns * rows);
  const gradient: Gradient = { x: 0, z: 0 };
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < columns; i += 1) {
      const u = along[0] + i * coarse;
      const v = across[0] + j * coarse;
      const k = j * columns + i;
      height[k] = reefHeight(worldX(u, v), worldZ(u, v), gradient);
      slopeU[k] = gradient.x * strikeX + gradient.z * strikeZ;
      slopeV[k] = -gradient.x * strikeZ + gradient.z * strikeX;
      const edge = i === 0 || j === 0 || i === columns - 1 || j === rows - 1;
      if (edge && height[k] > floor) throw new Error("the reef rises above its floor outside the bounds of its mesh");
    }
  }

  // Horizon-based occlusion: per direction, how far the highest rock within reach rises above the tangent plane.
  const occlusion = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < columns; i += 1) {
      const k = j * columns + i;
      let hidden = 0;
      for (const [di, dj] of directions) {
        const length = Math.hypot(di, dj);
        const tangent = (slopeU[k] * di + slopeV[k] * dj) / length;
        let horizon = tangent;
        for (const step of reach) {
          const ni = i + di * step;
          const nj = j + dj * step;
          if (ni < 0 || nj < 0 || ni >= columns || nj >= rows) break;
          horizon = Math.max(horizon, (height[nj * columns + ni] - height[k]) / (step * coarse * length));
        }
        hidden += horizon / Math.hypot(1, horizon) - tangent / Math.hypot(1, tangent);
      }
      occlusion[k] = 1 - hidden / directions.length;
    }
  }
  return { columns, rows, height, occlusion };
}

/** The reef's grid: positions on the datum plane (the vertex shader lifts them), and the occlusion per vertex. */
export function createReefMesh(): BufferGeometry {
  const grid = coarseGrid();
  const columns = Math.round((along[1] - along[0]) / spacing);
  const rows = Math.round((across[1] - across[0]) / spacing);
  const ratio = spacing / coarse;

  // A fine cell is drawn where the coarse cell around it holds rock within a metre of the floor.
  const coarseAt = (i: number, j: number) => grid.height[j * grid.columns + i];
  const drawn = (i: number, j: number) => {
    const ci = Math.min(Math.floor((i + 0.5) * ratio), grid.columns - 2);
    const cj = Math.min(Math.floor((j + 0.5) * ratio), grid.rows - 2);
    return Math.max(coarseAt(ci, cj), coarseAt(ci + 1, cj), coarseAt(ci, cj + 1), coarseAt(ci + 1, cj + 1)) > floor - 1;
  };

  const vertexOf = new Int32Array((columns + 1) * (rows + 1)).fill(-1);
  const cells: number[] = [];
  let vertexCount = 0;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < columns; i += 1) {
      if (!drawn(i, j)) continue;
      cells.push(i, j);
      for (const corner of [j * (columns + 1) + i, j * (columns + 1) + i + 1, (j + 1) * (columns + 1) + i, (j + 1) * (columns + 1) + i + 1]) {
        if (vertexOf[corner] < 0) vertexOf[corner] = vertexCount++;
      }
    }
  }

  const positions = new Float32Array(vertexCount * 3);
  const occlusion = new Float32Array(vertexCount);
  for (let j = 0; j <= rows; j += 1) {
    for (let i = 0; i <= columns; i += 1) {
      const index = vertexOf[j * (columns + 1) + i];
      if (index < 0) continue;
      const u = along[0] + i * spacing;
      const v = across[0] + j * spacing;
      positions[index * 3] = worldX(u, v);
      positions[index * 3 + 2] = worldZ(u, v);
      // Bilinear occlusion from the coarse grid.
      const fu = Math.min(i * ratio, grid.columns - 1.001);
      const fv = Math.min(j * ratio, grid.rows - 1.001);
      const ci = Math.floor(fu);
      const cj = Math.floor(fv);
      const tu = fu - ci;
      const tv = fv - cj;
      const at = (a: number, b: number) => grid.occlusion[(cj + b) * grid.columns + ci + a];
      occlusion[index] = (at(0, 0) * (1 - tu) + at(1, 0) * tu) * (1 - tv) + (at(0, 1) * (1 - tu) + at(1, 1) * tu) * tv;
    }
  }

  // Alternate the diagonals, so no direction is favoured.
  const indices = new Uint32Array((cells.length / 2) * 6);
  for (let c = 0; c < cells.length; c += 2) {
    const i = cells[c];
    const j = cells[c + 1];
    const a = vertexOf[j * (columns + 1) + i];
    const b = vertexOf[j * (columns + 1) + i + 1];
    const d = vertexOf[(j + 1) * (columns + 1) + i];
    const e = vertexOf[(j + 1) * (columns + 1) + i + 1];
    const o = c * 3;
    if ((i + j) % 2 === 0) indices.set([a, d, e, a, e, b], o);
    else indices.set([a, d, b, b, d, e], o);
  }

  // The shader computes the normals; three needs the attribute, or it shades the mesh flat.
  const normals = new Int8Array(vertexCount * 3);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 127;

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3, true));
  geometry.setAttribute("occlusion", new BufferAttribute(occlusion, 1));
  const baked = new Float32Array(vertexCount * 3);
  const slope: Gradient = { x: 0, z: 0 };
  for (let i = 0; i < vertexCount; i += 1) {
    baked[i * 3] = reefHeight(positions[i * 3] ?? 0, positions[i * 3 + 2] ?? 0, slope);
    baked[i * 3 + 1] = slope.x;
    baked[i * 3 + 2] = slope.z;
  }
  geometry.setAttribute("aReef", new BufferAttribute(baked, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  // The flat grid's bounds, raised to hold the rock the shader lifts it to.
  const centre = new Vector3(worldX((along[0] + along[1]) / 2, (across[0] + across[1]) / 2), 0, worldZ((along[0] + along[1]) / 2, (across[0] + across[1]) / 2));
  geometry.boundingSphere = new Sphere(centre, Math.hypot(along[1] - along[0], across[1] - across[0], 20) / 2);
  return geometry;
}
