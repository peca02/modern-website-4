import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from "three";
import { reefHeight } from "@/lib/lighthouse/reef";
import { bed } from "@/lib/lighthouse/tower";
import { reefMeshHeight } from "@/scene/reef/reefMesh";

/**
 * The bed's floor and wall as their own meshes, with every edge vertex on the bed's circle, so the cut stays a
 * crisp circle where the reef's 0.15 m grid would step. The vertex shader sets the floor at the cut's current level
 * and stretches the wall from it up to the rock around (the `rim` attribute; `lift` 0 at the wall's foot, 1 at its
 * top). The floor's rim is far below any level, so it always lies at the level.
 */

/** Points around the circle: at the bed's radius a chord departs from the circle by about a tenth of a millimetre. */
const segments = 512;
/** Rings of the floor's polar grid. */
const rings = 12;
/** Grid step for finding the highest rock inside the circle, metres. */
const searchStep = 0.2;

/**
 * The rock the bed is cut into: the drawn reef's heights around the circle (so the wall's top meets it without a
 * seam), their mean, and the highest rock inside the circle.
 */
export const bedRock = (() => {
  const rim = new Float32Array(segments);
  let top = -Infinity;
  let sum = 0;
  for (let i = 0; i < segments; i += 1) {
    const angle = (2 * Math.PI * i) / segments;
    const height = reefMeshHeight(Math.cos(angle) * bed.radius, Math.sin(angle) * bed.radius);
    rim[i] = height;
    top = Math.max(top, height);
    sum += height;
  }
  const steps = Math.ceil(bed.radius / searchStep);
  for (let i = -steps; i <= steps; i += 1) {
    for (let j = -steps; j <= steps; j += 1) {
      const x = i * searchStep;
      const z = j * searchStep;
      if (x * x + z * z < bed.radius * bed.radius) top = Math.max(top, reefHeight(x, z));
    }
  }
  return { rim, top, mean: sum / segments };
})();

function geometryOf(positions: Float32Array, normals: Float32Array, rim: Float32Array, lift: Float32Array, indices: Uint32Array): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("rim", new BufferAttribute(rim, 1));
  geometry.setAttribute("lift", new BufferAttribute(lift, 1));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.boundingSphere = new Sphere(new Vector3(0, (bed.floor + bedRock.top) / 2, 0), Math.hypot(bed.radius, bedRock.top - bed.floor));
  return geometry;
}

/** A polar grid over the circle facing up: a centre vertex and rings of `segments` vertices, the last on the circle. */
export function createBedFloor(): BufferGeometry {
  const count = 1 + rings * segments;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  for (let v = 0; v < count; v += 1) normals[v * 3 + 1] = 1;
  for (let ring = 1; ring <= rings; ring += 1) {
    const radius = (bed.radius * ring) / rings;
    for (let i = 0; i < segments; i += 1) {
      const angle = (2 * Math.PI * i) / segments;
      const v = 1 + (ring - 1) * segments + i;
      positions[v * 3] = Math.cos(angle) * radius;
      positions[v * 3 + 2] = Math.sin(angle) * radius;
    }
  }
  const indices: number[] = [];
  const at = (ring: number, i: number) => (ring === 0 ? 0 : 1 + (ring - 1) * segments + (i % segments));
  for (let i = 0; i < segments; i += 1) indices.push(0, at(1, i + 1), at(1, i));
  for (let ring = 1; ring < rings; ring += 1) {
    for (let i = 0; i < segments; i += 1) {
      indices.push(at(ring, i), at(ring + 1, i + 1), at(ring + 1, i), at(ring, i), at(ring, i + 1), at(ring + 1, i + 1));
    }
  }
  return geometryOf(positions, normals, new Float32Array(count).fill(-1e3), new Float32Array(count), Uint32Array.from(indices));
}

/** The wall around the circle facing the axis: a foot and a top vertex at each point of the circle. */
export function createBedWall(): BufferGeometry {
  const count = 2 * segments;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const rim = new Float32Array(count);
  const lift = new Float32Array(count);
  for (let i = 0; i < segments; i += 1) {
    const angle = (2 * Math.PI * i) / segments;
    for (let k = 0; k < 2; k += 1) {
      const v = 2 * i + k;
      positions[v * 3] = Math.cos(angle) * bed.radius;
      positions[v * 3 + 2] = Math.sin(angle) * bed.radius;
      normals[v * 3] = -Math.cos(angle);
      normals[v * 3 + 2] = -Math.sin(angle);
      rim[v] = bedRock.rim[i] ?? bed.floor;
      lift[v] = k;
    }
  }
  const indices: number[] = [];
  for (let i = 0; i < segments; i += 1) {
    const foot = 2 * i;
    const top = foot + 1;
    const nextFoot = 2 * ((i + 1) % segments);
    const nextTop = nextFoot + 1;
    indices.push(foot, nextFoot, top, top, nextFoot, nextTop);
  }
  return geometryOf(positions, normals, rim, lift, Uint32Array.from(indices));
}
