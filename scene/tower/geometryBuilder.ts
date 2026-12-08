import { BufferGeometry, Float32BufferAttribute, Vector3, type Matrix4 } from "three";

/**
 * Merged, flat-shaded geometry in metres: boxes, square members between two points, quads and other geometries
 * flattened into one position and normal buffer. The crane and the shaft's iron are built with it.
 */
export class Builder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];

  private vertex(p: Vector3, n: Vector3): void {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
  }

  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, n: Vector3): void {
    this.vertex(a, n);
    this.vertex(b, n);
    this.vertex(c, n);
    this.vertex(a, n);
    this.vertex(c, n);
    this.vertex(d, n);
  }

  /** A box around a centre with three orthogonal half-extent vectors forming a right-handed set. */
  box(centre: Vector3, ex: Vector3, ey: Vector3, ez: Vector3): this {
    const axes = [
      [ex, ey, ez],
      [ey, ez, ex],
      [ez, ex, ey],
    ] as const;
    const p = () => centre.clone();
    for (const [u, v, w] of axes) {
      const n = u.clone().normalize();
      this.quad(p().add(u).sub(v).sub(w), p().add(u).add(v).sub(w), p().add(u).add(v).add(w), p().add(u).sub(v).add(w), n);
      const m = n.clone().negate();
      this.quad(p().sub(u).sub(v).sub(w), p().sub(u).sub(v).add(w), p().sub(u).add(v).add(w), p().sub(u).add(v).sub(w), m);
    }
    return this;
  }

  /** An axis-aligned box between two corners. */
  block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): this {
    return this.box(
      new Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
      new Vector3((x1 - x0) / 2, 0, 0),
      new Vector3(0, (y1 - y0) / 2, 0),
      new Vector3(0, 0, (z1 - z0) / 2),
    );
  }

  /** A square member of this width from a to b. */
  beam(a: readonly [number, number, number], b: readonly [number, number, number], width: number): this {
    const from = new Vector3(...a);
    const to = new Vector3(...b);
    const axis = to.clone().sub(from);
    const half = axis.length() / 2;
    axis.normalize();
    const hint = Math.abs(axis.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    const side = new Vector3().crossVectors(axis, hint).normalize();
    const up = new Vector3().crossVectors(side, axis).normalize();
    return this.box(from.add(to).multiplyScalar(0.5), axis.multiplyScalar(half), up.multiplyScalar(width / 2), side.multiplyScalar(width / 2));
  }

  /** Another geometry, transformed and flattened. */
  add(geometry: BufferGeometry, matrix: Matrix4): this {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.applyMatrix4(matrix);
    const position = flat.getAttribute("position");
    const normal = flat.getAttribute("normal");
    for (let i = 0; i < position.count; i += 1) {
      this.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
    }
    geometry.dispose();
    return this;
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}
