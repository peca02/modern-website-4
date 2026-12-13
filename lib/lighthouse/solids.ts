/**
 * Simple solids the model places by hand-free formulas (the rooms' furniture, the lantern's parts), with the two
 * things the model's checks need from them: points on their surfaces no further apart than a spacing, and whether a
 * point lies inside one grown by a margin. Heights are metres above chart datum, plan angles atan2(z, x) (tower.ts).
 */

export type Point3 = readonly [x: number, y: number, z: number];
/** A point of a profile in a vertical half-plane: its distance from the axis (or along the plane) and its height. */
export type ProfilePoint = readonly [r: number, y: number];

/** A box: its size runs along its own axes, x toward plan angle `yaw`, y up, z toward yaw + 90°. */
export type Box = { readonly kind: "box"; readonly centre: Point3; readonly size: Point3; readonly yaw: number };
/** A slab curved round the axis: radii, plan angles (unwrapped, from < to) and heights. */
export type Sector = { readonly kind: "sector"; readonly radii: readonly [number, number]; readonly angles: readonly [number, number]; readonly heights: readonly [number, number] };
/** A cylinder between the centres of its two ends. */
export type Cylinder = { readonly kind: "cylinder"; readonly from: Point3; readonly to: Point3; readonly radius: number };
/** A profile (r, y), a simple polygon, turned round the vertical axis through plan angles (unwrapped, from < to). */
export type Revolved = { readonly kind: "revolved"; readonly profile: readonly ProfilePoint[]; readonly angles: readonly [number, number] };
/** An outline (distance from the axis, height), a simple polygon, in the vertical half-plane at a plan angle, `thickness` thick across it. */
export type Slab = { readonly kind: "slab"; readonly outline: readonly ProfilePoint[]; readonly angle: number; readonly thickness: number };
/** An outline in plan (x, z), a simple polygon, standing between two heights. */
export type Prism = { readonly kind: "prism"; readonly outline: readonly ProfilePoint[]; readonly heights: readonly [number, number] };
/** A ball round its centre. */
export type Sphere = { readonly kind: "sphere"; readonly centre: Point3; readonly radius: number };

export type Shape = Box | Sector | Cylinder | Revolved | Slab | Prism | Sphere;

/** A plan angle wrapped into [0, 2π). */
function wrapTurn(angle: number): number {
  const turn = 2 * Math.PI;
  return ((angle % turn) + turn) % turn;
}

/** Whether a plan angle lies within an unwrapped span [from, to] (less than a turn). */
function within(angle: number, from: number, to: number): boolean {
  return wrapTurn(angle - from) <= to - from;
}

const steps = (length: number, spacing: number) => Math.max(1, Math.ceil(Math.abs(length) / spacing));

function grid(points: Point3[], nu: number, nv: number, at: (u: number, v: number) => Point3): void {
  for (let i = 0; i <= nu; i += 1) for (let j = 0; j <= nv; j += 1) points.push(at(i / nu, j / nv));
}

/** Points along a closed polygon's edges, no further apart than `spacing`, its corners among them. */
export function outlinePoints(polygon: readonly ProfilePoint[], spacing: number): ProfilePoint[] {
  const out: ProfilePoint[] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length] ?? a;
    const n = steps(Math.hypot(b[0] - a[0], b[1] - a[1]), spacing);
    for (let k = 0; k < n; k += 1) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  return out;
}

/** Points inside a polygon on a grid of `spacing`, and its outline: what a flat face of it holds. */
function facePoints(polygon: readonly ProfilePoint[], spacing: number): ProfilePoint[] {
  const out = outlinePoints(polygon, spacing);
  const us = polygon.map((p) => p[0]);
  const vs = polygon.map((p) => p[1]);
  for (let u = Math.min(...us) + spacing / 2; u < Math.max(...us); u += spacing) {
    for (let v = Math.min(...vs) + spacing / 2; v < Math.max(...vs); v += spacing) if (insidePolygon(polygon, u, v, 0)) out.push([u, v]);
  }
  return out;
}

/** Whether (u, v) lies inside a closed polygon, or within `margin` of its outline. */
export function insidePolygon(polygon: readonly ProfilePoint[], u: number, v: number, margin: number): boolean {
  let inside = false;
  let near = false;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length] ?? a;
    if (a[1] > v !== b[1] > v && u < a[0] + ((v - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
    if (margin > 0) {
      const du = b[0] - a[0];
      const dv = b[1] - a[1];
      const t = Math.min(1, Math.max(0, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1)));
      if (Math.hypot(u - a[0] - du * t, v - a[1] - dv * t) <= margin) near = true;
    }
  });
  return inside || near;
}

/** Points on a shape's surface no further apart than `spacing` (every edge and corner among them), for the checks and drawings. */
export function shapePoints(shape: Shape, spacing: number): Point3[] {
  const points: Point3[] = [];
  if (shape.kind === "box") {
    const [cx, cy, cz] = shape.centre;
    const [sx, sy, sz] = shape.size;
    const c = Math.cos(shape.yaw);
    const s = Math.sin(shape.yaw);
    const world = (lx: number, ly: number, lz: number): Point3 => [cx + lx * c - lz * s, cy + ly, cz + lx * s + lz * c];
    for (const sign of [-0.5, 0.5]) {
      grid(points, steps(sy, spacing), steps(sz, spacing), (u, v) => world(sign * sx, (u - 0.5) * sy, (v - 0.5) * sz));
      grid(points, steps(sx, spacing), steps(sz, spacing), (u, v) => world((u - 0.5) * sx, sign * sy, (v - 0.5) * sz));
      grid(points, steps(sx, spacing), steps(sy, spacing), (u, v) => world((u - 0.5) * sx, (v - 0.5) * sy, sign * sz));
    }
  } else if (shape.kind === "sector") {
    const [r0, r1] = shape.radii;
    const [a0, a1] = shape.angles;
    const [y0, y1] = shape.heights;
    const world = (r: number, a: number, y: number): Point3 => [Math.cos(a) * r, y, Math.sin(a) * r];
    const na = steps((a1 - a0) * r1, spacing);
    for (const r of [r0, r1]) grid(points, na, steps(y1 - y0, spacing), (u, v) => world(r, a0 + u * (a1 - a0), y0 + v * (y1 - y0)));
    for (const y of [y0, y1]) grid(points, steps(r1 - r0, spacing), na, (u, v) => world(r0 + u * (r1 - r0), a0 + v * (a1 - a0), y));
    for (const a of [a0, a1]) grid(points, steps(r1 - r0, spacing), steps(y1 - y0, spacing), (u, v) => world(r0 + u * (r1 - r0), a, y0 + v * (y1 - y0)));
  } else if (shape.kind === "cylinder") {
    const [fx, fy, fz] = shape.from;
    const d: Point3 = [shape.to[0] - fx, shape.to[1] - fy, shape.to[2] - fz];
    const length = Math.hypot(...d);
    const axis: Point3 = [d[0] / length, d[1] / length, d[2] / length];
    const seed: Point3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cross = (a: Point3, b: Point3): Point3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const u0 = cross(axis, seed);
    const un = Math.hypot(...u0);
    const u: Point3 = [u0[0] / un, u0[1] / un, u0[2] / un];
    const v = cross(axis, u);
    const around = Math.max(12, steps(2 * Math.PI * shape.radius, spacing));
    const world = (t: number, r: number, a: number): Point3 => {
      const cu = Math.cos(a) * r;
      const cv = Math.sin(a) * r;
      return [fx + d[0] * t + u[0] * cu + v[0] * cv, fy + d[1] * t + u[1] * cu + v[1] * cv, fz + d[2] * t + u[2] * cu + v[2] * cv];
    };
    grid(points, steps(length, spacing), around, (t, a) => world(t, shape.radius, a * 2 * Math.PI));
    for (const t of [0, 1]) grid(points, steps(shape.radius, spacing), around, (r, a) => world(t, r * shape.radius, a * 2 * Math.PI));
  } else if (shape.kind === "revolved") {
    const [a0, a1] = shape.angles;
    const reach = Math.max(...shape.profile.map((p) => p[0]));
    const na = steps((a1 - a0) * reach, spacing);
    const world = (p: ProfilePoint, a: number): Point3 => [Math.cos(a) * p[0], p[1], Math.sin(a) * p[0]];
    const outline = outlinePoints(shape.profile, spacing);
    for (let k = 0; k <= na; k += 1) for (const p of outline) points.push(world(p, a0 + ((a1 - a0) * k) / na));
    if (a1 - a0 < 2 * Math.PI - 1e-9) for (const a of [a0, a1]) for (const p of facePoints(shape.profile, spacing)) points.push(world(p, a));
  } else if (shape.kind === "sphere") {
    const [cx, cy, cz] = shape.centre;
    const r = shape.radius;
    grid(points, Math.max(6, steps(Math.PI * r, spacing)), Math.max(12, steps(2 * Math.PI * r, spacing)), (u, v) => {
      const latitude = Math.PI * (u - 0.5);
      const longitude = 2 * Math.PI * v;
      return [cx + r * Math.cos(latitude) * Math.cos(longitude), cy + r * Math.sin(latitude), cz + r * Math.cos(latitude) * Math.sin(longitude)];
    });
  } else if (shape.kind === "prism") {
    const [y0, y1] = shape.heights;
    for (const y of [y0, y1]) for (const [x, z] of facePoints(shape.outline, spacing)) points.push([x, y, z]);
    const up = steps(y1 - y0, spacing);
    for (const [x, z] of outlinePoints(shape.outline, spacing)) for (let k = 1; k < up; k += 1) points.push([x, y0 + ((y1 - y0) * k) / up, z]);
  } else {
    const c = Math.cos(shape.angle);
    const s = Math.sin(shape.angle);
    for (const side of [-0.5, 0.5]) {
      for (const [d, y] of facePoints(shape.outline, spacing)) points.push([d * c - side * shape.thickness * s, y, d * s + side * shape.thickness * c]);
    }
    const across = steps(shape.thickness, spacing);
    for (const [d, y] of outlinePoints(shape.outline, spacing)) {
      for (let k = 1; k < across; k += 1) {
        const w = (k / across - 0.5) * shape.thickness;
        points.push([d * c - w * s, y, d * s + w * c]);
      }
    }
  }
  return points;
}

/** Whether a point lies inside a shape grown by `margin` on every side. */
export function insideShape(shape: Shape, p: Point3, margin: number): boolean {
  const [x, y, z] = p;
  if (shape.kind === "box") {
    const dx = x - shape.centre[0];
    const dz = z - shape.centre[2];
    const c = Math.cos(shape.yaw);
    const s = Math.sin(shape.yaw);
    return (
      Math.abs(dx * c + dz * s) <= shape.size[0] / 2 + margin &&
      Math.abs(y - shape.centre[1]) <= shape.size[1] / 2 + margin &&
      Math.abs(-dx * s + dz * c) <= shape.size[2] / 2 + margin
    );
  }
  if (shape.kind === "sector") {
    const r = Math.hypot(x, z);
    const grow = margin / Math.max(r, 1e-6);
    return (
      r >= shape.radii[0] - margin &&
      r <= shape.radii[1] + margin &&
      y >= shape.heights[0] - margin &&
      y <= shape.heights[1] + margin &&
      within(Math.atan2(z, x), shape.angles[0] - grow, shape.angles[1] + grow)
    );
  }
  if (shape.kind === "revolved") {
    const r = Math.hypot(x, z);
    const grow = margin / Math.max(r, 1e-6);
    if (shape.angles[1] - shape.angles[0] < 2 * Math.PI - 1e-9 && !within(Math.atan2(z, x), shape.angles[0] - grow, shape.angles[1] + grow)) return false;
    return insidePolygon(shape.profile, r, y, margin);
  }
  if (shape.kind === "prism") {
    return y >= shape.heights[0] - margin && y <= shape.heights[1] + margin && insidePolygon(shape.outline, x, z, margin);
  }
  if (shape.kind === "sphere") return Math.hypot(x - shape.centre[0], y - shape.centre[1], z - shape.centre[2]) <= shape.radius + margin;
  if (shape.kind === "slab") {
    const c = Math.cos(shape.angle);
    const s = Math.sin(shape.angle);
    const along = x * c + z * s;
    const across = -x * s + z * c;
    return Math.abs(across) <= shape.thickness / 2 + margin && insidePolygon(shape.outline, along, y, margin);
  }
  const d: Point3 = [shape.to[0] - shape.from[0], shape.to[1] - shape.from[1], shape.to[2] - shape.from[2]];
  const lengthSquared = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const w: Point3 = [x - shape.from[0], y - shape.from[1], z - shape.from[2]];
  const t = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / lengthSquared;
  const length = Math.sqrt(lengthSquared);
  if (t < -margin / length || t > 1 + margin / length) return false;
  const off: Point3 = [w[0] - d[0] * t, w[1] - d[1] * t, w[2] - d[2] * t];
  return Math.hypot(...off) <= shape.radius + margin;
}

export type Bounds = { readonly low: Point3; readonly high: Point3 };

export function boundsOf(points: readonly Point3[]): Bounds {
  let [lx, ly, lz] = [Infinity, Infinity, Infinity];
  let [hx, hy, hz] = [-Infinity, -Infinity, -Infinity];
  for (const [x, y, z] of points) {
    lx = Math.min(lx, x);
    ly = Math.min(ly, y);
    lz = Math.min(lz, z);
    hx = Math.max(hx, x);
    hy = Math.max(hy, y);
    hz = Math.max(hz, z);
  }
  return { low: [lx, ly, lz], high: [hx, hy, hz] };
}

export function meet(a: Bounds, b: Bounds, margin: number): boolean {
  return (
    a.low[0] <= b.high[0] + margin &&
    b.low[0] <= a.high[0] + margin &&
    a.low[1] <= b.high[1] + margin &&
    b.low[1] <= a.high[1] + margin &&
    a.low[2] <= b.high[2] + margin &&
    b.low[2] <= a.high[2] + margin
  );
}

export const pointBounds = (p: Point3): Bounds => ({ low: p, high: p });
