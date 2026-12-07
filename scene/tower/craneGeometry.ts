import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, TorusGeometry, Vector3 } from "three";
import { jib, mast, plinth } from "@/scene/tower/crane";

/**
 * The crane's parts as merged, flat-shaded geometry: square iron members between two points, plates and drums, all in
 * metres. The mast and the plinth are in world heights around the mast's axis; the slewing parts sit on the jib's
 * bottom chords (y = 0) with the jib along +x; the trolley, the ropes and the hook block hang from the trolley.
 */

/** Height above datum to which the mast is built; the climbing frame hides it above the slewing head. */
const mastTop = 60;

class Builder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];

  private vertex(p: Vector3, n: Vector3): void {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
  }

  private quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, n: Vector3): void {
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

const chord = 0.11;
const lacing = 0.055;

/** A cylinder with its axis along y from y0 to y1, at (x, z). */
function drum(radius: number, y0: number, y1: number, segments = 20): CylinderGeometry {
  const geometry = new CylinderGeometry(radius, radius, y1 - y0, segments);
  geometry.translate(0, (y0 + y1) / 2, 0);
  return geometry;
}

/** The granite plinth set into the rock under the mast, around the mast's axis, in world heights. */
function createPlinth(): BufferGeometry {
  const h = plinth.half;
  return new Builder().block(-h, plinth.bottom, -h, h, plinth.top, h).build();
}

/** The mast: a square lattice of four chords laced in a zigzag on every face, with its base frame, in world heights. */
function createMast(): BufferGeometry {
  const b = new Builder();
  const w = mast.width / 2;
  const y0 = plinth.top;
  const base = y0 + 0.28;
  b.beam([-1.15, y0 + 0.14, 0], [1.15, y0 + 0.14, 0], 0.26).beam([0, y0 + 0.14, -1.15], [0, y0 + 0.14, 1.15], 0.26);
  const corners = [
    [w, w],
    [-w, w],
    [-w, -w],
    [w, -w],
  ] as const;
  for (const [x, z] of corners) {
    b.block(x - 0.16, base, z - 0.16, x + 0.16, base + 0.04, z + 0.16);
    b.beam([x, base, z], [x, mastTop, z], chord);
    // Stays from the base frame's ends to the chords.
    b.beam([x * 2.2, y0 + 0.28, z * 0.2], [x, base + 1.6, z], lacing * 1.3);
  }
  const sections = Math.ceil((mastTop - base) / mast.section);
  for (let i = 0; i < sections; i += 1) {
    const ya = base + i * mast.section;
    const yb = ya + mast.section;
    for (let f = 0; f < 4; f += 1) {
      const a = corners[f];
      const c = corners[(f + 1) % 4];
      if (!a || !c) continue;
      b.beam([a[0], ya, a[1]], [c[0], ya, c[1]], lacing);
      const flip = (i + f) % 2 === 0;
      const from = flip ? a : c;
      const to = flip ? c : a;
      b.beam([from[0], ya, from[1]], [to[0], yb, to[1]], lacing);
    }
  }
  return b.build();
}

/** The climbing frame: a cage around the mast's top, under the slewing head (y = 0 at the jib's bottom chords). */
function createClimbingFrame(): BufferGeometry {
  const b = new Builder();
  const w = mast.width / 2 + 0.2;
  const corners = [
    [w, w],
    [-w, w],
    [-w, -w],
    [w, -w],
  ] as const;
  const bottom = -2.75;
  const top = -0.55;
  for (const [x, z] of corners) b.beam([x, bottom, z], [x, top, z], 0.12);
  for (const y of [bottom, -1.65, top - 0.06]) {
    for (let f = 0; f < 4; f += 1) {
      const a = corners[f];
      const c = corners[(f + 1) % 4];
      if (a && c) b.beam([a[0], y, a[1]], [c[0], y, c[1]], 0.1);
    }
  }
  for (let f = 0; f < 4; f += 1) {
    const a = corners[f];
    const c = corners[(f + 1) % 4];
    if (a && c) b.beam([a[0], bottom, a[1]], [c[0], -1.65, c[1]], lacing);
  }
  return b.build();
}

/** Everything that slews: turntable, deck, cab, head, jib, counter-jib, pendants and drum (iron only). */
function createSlewing(): BufferGeometry {
  const b = new Builder();
  b.add(drum(0.8, -0.55, -0.25, 28), new Matrix4());
  b.block(-1.05, -0.25, -0.8, 1.05, -0.05, 0.8);

  // The cab beside the head, under the jib's root.
  b.block(-0.25, -1.55, 0.82, 1.1, -0.3, 1.85);
  b.block(-0.3, -0.3, 0.78, 1.15, -0.24, 1.9);
  b.beam([0.4, -0.25, 0.8], [0.4, -1.4, 0.84], 0.08);

  // The head: four legs to an apex over the mast, braced halfway.
  const { apex } = jib;
  const legs = [
    [0.5, 0.5],
    [-0.5, 0.5],
    [-0.5, -0.5],
    [0.5, -0.5],
  ] as const;
  for (const [x, z] of legs) b.beam([x, -0.05, z], [0, apex, 0], chord);
  for (const y of [1.2, 2.3]) {
    const s = 1 - (y + 0.05) / (apex + 0.05);
    for (let f = 0; f < 4; f += 1) {
      const a = legs[f];
      const c = legs[(f + 1) % 4];
      if (a && c) b.beam([a[0] * s, y, a[1] * s], [c[0] * s, y, c[1] * s], lacing);
    }
  }
  b.block(-0.16, apex - 0.1, -0.16, 0.16, apex + 0.12, 0.16);

  // The jib: a triangular lattice, two bottom chords for the trolley and a top chord, laced as a Warren truss.
  const root = 0.5;
  const topEnd = jib.length - 0.9;
  const tipZ = 0.4;
  const height = 0.9;
  b.beam([root, 0, -tipZ], [jib.length, 0, -tipZ], chord).beam([root, 0, tipZ], [jib.length, 0, tipZ], chord);
  b.beam([root, height, 0], [topEnd, height, 0], chord);
  b.beam([topEnd, height, 0], [jib.length, 0, -tipZ], lacing * 1.4).beam([topEnd, height, 0], [jib.length, 0, tipZ], lacing * 1.4);
  b.beam([jib.length, 0, -tipZ], [jib.length, 0, tipZ], lacing);
  b.beam([root, 0, -tipZ], [root, height, 0], lacing * 1.4).beam([root, 0, tipZ], [root, height, 0], lacing * 1.4);
  const panels = Math.round((topEnd - root) / 1);
  for (let i = 0; i < panels; i += 1) {
    const x0 = root + ((topEnd - root) * i) / panels;
    const x1 = root + ((topEnd - root) * (i + 1)) / panels;
    const xm = (x0 + x1) / 2;
    for (const z of [-tipZ, tipZ]) {
      b.beam([x0, 0, z], [xm, height, 0], lacing).beam([xm, height, 0], [x1, 0, z], lacing);
    }
    b.beam([x0, 0, -tipZ], [x0, 0, tipZ], lacing);
    b.beam(i % 2 === 0 ? [x0, 0, -tipZ] : [x0, 0, tipZ], i % 2 === 0 ? [x1, 0, tipZ] : [x1, 0, -tipZ], lacing * 0.8);
  }

  // The counter-jib: a flat frame with a walkway and rails, the hoist's drum and motor, the counterweight at its end.
  const back = -jib.counter;
  const cz = 0.45;
  b.beam([-0.5, 0, -cz], [back, 0, -cz], 0.14).beam([-0.5, 0, cz], [back, 0, cz], 0.14);
  const bays = 5;
  for (let i = 0; i <= bays; i += 1) {
    const x = -0.5 + ((back + 0.5) * i) / bays;
    b.beam([x, 0, -cz], [x, 0, cz], lacing);
    for (const z of [-cz, cz]) b.beam([x, 0, z], [x, 0.85, z], 0.04);
    if (i < bays) {
      const xn = -0.5 + ((back + 0.5) * (i + 1)) / bays;
      b.beam([x, 0, i % 2 === 0 ? -cz : cz], [xn, 0, i % 2 === 0 ? cz : -cz], lacing * 0.8);
    }
  }
  for (const z of [-cz, cz]) b.beam([-0.5, 0.85, z], [back, 0.85, z], 0.04);
  b.block(-3.9, 0.06, -0.32, -0.6, 0.09, 0.32);
  b.add(drum(0.3, -0.35, 0.35, 20), new Matrix4().makeRotationX(Math.PI / 2).setPosition(-2.4, 0.38, 0));
  b.block(-3.25, 0.09, -0.26, -2.8, 0.55, 0.26);

  // Pendants from the apex to the jib's top chord and to the counter-jib.
  b.beam([0, apex, 0], [10.5, height, 0], 0.045);
  for (const z of [-cz, cz]) b.beam([0, apex, 0], [-3.95, 0.05, z], 0.045);
  return b.build();
}

/** The counterweight: three granite blocks at the counter-jib's end. */
function createCounterweight(): BufferGeometry {
  const b = new Builder();
  const back = -jib.counter;
  for (let i = 0; i < 3; i += 1) {
    const y = 0.07 + i * 0.57;
    b.block(back + 0.04, y, -0.56, back + 0.94, y + 0.55, 0.56);
  }
  return b.build();
}

/** The cab's windows, a hair proud of its front and outer faces. */
function createCabGlass(): BufferGeometry {
  const b = new Builder();
  b.block(1.1, -1.25, 0.92, 1.115, -0.4, 1.75);
  b.block(-0.15, -1.25, 1.85, 1.0, -0.4, 1.865);
  return b.build();
}

/** The trolley under the jib's bottom chords, at x = 0, with its two sheaves. */
function createTrolley(): BufferGeometry {
  const b = new Builder();
  b.block(-0.42, -0.28, -0.5, 0.42, -0.08, 0.5);
  for (const x of [-0.32, 0.32]) {
    for (const z of [-0.4, 0.4]) b.add(drum(0.07, -0.05, 0.05, 12), new Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, -0.02, z));
  }
  for (const z of [-0.1, 0.1]) b.add(drum(0.11, -0.03, 0.03, 14), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, -0.34, z));
  return b.build();
}

/** The hoist ropes: two falls from y = 0 down to y = −1, scaled to their length. */
function createRopes(): BufferGeometry {
  const b = new Builder();
  for (const z of [-0.1, 0.1]) b.add(drum(0.014, -1, 0, 6), new Matrix4().makeTranslation(0, 0, z));
  return b.build();
}

/** The hook block: sheaves between cheek plates over a forged hook whose bowl's lowest point is at y = 0. */
function createHookBlock(): BufferGeometry {
  const b = new Builder();
  b.block(-0.2, 0.3, -0.12, 0.2, 0.62, -0.08).block(-0.2, 0.3, 0.08, 0.2, 0.62, 0.12);
  b.add(drum(0.15, -0.06, 0.06, 16), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.5, 0));
  b.block(-0.13, 0.24, -0.1, 0.13, 0.31, 0.1);
  b.add(drum(0.035, 0.13, 0.25, 10), new Matrix4());
  const hook = new TorusGeometry(0.1, 0.03, 8, 20, Math.PI * 1.45);
  b.add(hook, new Matrix4().makeRotationZ(Math.PI * 0.78).setPosition(0, 0.1, 0));
  return b.build();
}

/** One leg of the sling: a chain from y = 0 to y = 1, oriented and scaled per frame. */
function createSlingLeg(): BufferGeometry {
  return new Builder().add(drum(0.016, 0, 1, 6), new Matrix4()).build();
}

export type CraneParts = {
  plinth: BufferGeometry;
  mast: BufferGeometry;
  climbingFrame: BufferGeometry;
  slewing: BufferGeometry;
  counterweight: BufferGeometry;
  cabGlass: BufferGeometry;
  trolley: BufferGeometry;
  ropes: BufferGeometry;
  hookBlock: BufferGeometry;
  slingLeg: BufferGeometry;
};

export function createCraneParts(): CraneParts {
  return {
    plinth: createPlinth(),
    mast: createMast(),
    climbingFrame: createClimbingFrame(),
    slewing: createSlewing(),
    counterweight: createCounterweight(),
    cabGlass: createCabGlass(),
    trolley: createTrolley(),
    ropes: createRopes(),
    hookBlock: createHookBlock(),
    slingLeg: createSlingLeg(),
  };
}
