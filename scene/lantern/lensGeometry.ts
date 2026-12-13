import { BufferGeometry, Float32BufferAttribute, Vector2, Vector3 } from "three";
import { lensRingArrival } from "@/lib/build";
import { glassBounds, lens, lensSections, ringsOf, type GlassBound, type LensRing, type LensSection } from "@/lib/lighthouse/lantern";
import type { ProfilePoint } from "@/lib/lighthouse/solids";
import { seedOf } from "@/scene/lantern/lanternGeometry";
import { outlineNormals, ShapeWriter, simplified, turnStep } from "@/scene/tower/shapeGeometry";

/**
 * The lens's glass (lib/lighthouse/lantern.ts lensRings) as one geometry per kind of section, a bullseye panel and a
 * sixth of the back, in a frame turned so the section's centre lies at plan angle 0; each section is an instance of it
 * turned back to its own centre (scene/lantern/Lens.tsx). Each ring's profile, without its nearly collinear points, is
 * turned round its axis (the panel's horizontal axis in front, the vertical axis behind) in steps whose chord stays
 * within a millimetre of the arc (scene/tower/shapeGeometry.ts turnStep), then clipped on the CPU to the section's
 * share of the lens (glassBounds: its two joint planes and the glass's two levels), so the cut follows the planes
 * exactly and no fragment is discarded; the astragals and the frame's rings stand over the cut faces. The facets are
 * flat across the profile and smooth round the turn, and every triangle is wound toward its normal. Each vertex carries
 * its ring's arrival as aPart: start, set (lib/build.ts lensRingArrival), a seed, and the ring's id.
 */

export type LensKind = LensSection["kind"];

type Corner = { readonly p: Vector3; readonly n: Vector3 };

/** A section's glass, the vertices relative to the focus in the frame where its centre lies at plan angle 0. */
type Frame = { readonly section: LensSection; readonly bounds: readonly GlassBound[] };

function frameOf(kind: LensKind): Frame {
  const section = lensSections.find((s) => s.kind === kind);
  if (!section) throw new Error(`The lens has no ${kind} section`);
  const c = Math.cos(section.centre);
  const s = Math.sin(section.centre);
  // A plan direction at angle a lies at a − centre in this frame.
  const bounds = glassBounds(section).map(({ normal: [x, y, z], offset }): GlassBound => ({ normal: [x * c + z * s, y, -x * s + z * c], offset }));
  return { section, bounds };
}

/** Keeps the part of a convex polygon on the glass's side of a plane, its normals interpolated along the cut edges. */
function clip(polygon: readonly Corner[], bound: GlassBound): Corner[] {
  const [nx, ny, nz] = bound.normal;
  const side = (c: Corner) => nx * c.p.x + ny * c.p.y + nz * c.p.z - bound.offset;
  const kept: Corner[] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length] ?? a;
    const da = side(a);
    const db = side(b);
    if (da >= 0) kept.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      kept.push({ p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize() });
    }
  });
  return kept;
}

/** A ring's profile turned round its axis: where a profile point lies at a turn angle, where a profile normal points there, and the turn's angles. */
type Turn = {
  readonly angles: readonly number[];
  readonly point: (q: ProfilePoint, angle: number) => Vector3;
  readonly normal: (n: Vector2, angle: number) => Vector3;
  /** The profile coordinate that is the distance from the axis. */
  readonly radial: 0 | 1;
};

function turnOf(ring: LensRing, profile: readonly ProfilePoint[], section: LensSection): Turn {
  const steps = (from: number, to: number, reach: number) => {
    const count = Math.max(1, Math.ceil((to - from) / turnStep(reach)));
    return Array.from({ length: count + 1 }, (_, k) => from + ((to - from) * k) / count);
  };
  if (ring.zone === "back") {
    // (r, y) round the vertical axis, over the section's span.
    const half = (section.to - section.from) / 2;
    return {
      angles: steps(-half, half, Math.max(...profile.map((q) => q[0]))),
      point: ([r, y], a) => new Vector3(r * Math.cos(a), y, r * Math.sin(a)),
      normal: (n, a) => new Vector3(n.x * Math.cos(a), n.y, n.x * Math.sin(a)).normalize(),
      radial: 0,
    };
  }
  // (x along the panel's axis, ρ from it) round that axis: ρ's direction turns from the side (+z) up (+y).
  return {
    angles: steps(0, 2 * Math.PI, Math.max(...profile.map((q) => q[1]))),
    point: ([along, rho], psi) => new Vector3(along, rho * Math.sin(psi), rho * Math.cos(psi)),
    normal: (n, psi) => new Vector3(n.x, n.y * Math.sin(psi), n.y * Math.cos(psi)).normalize(),
    radial: 1,
  };
}

function addRing(writer: ShapeWriter, ring: LensRing, frame: Frame): void {
  const profile = simplified(ring.profile);
  const turn = turnOf(ring, profile, frame.section);
  const points = profile.map((q) => turn.angles.map((a) => turn.point(q, a)));
  const normals = outlineNormals(profile);
  const steps = turn.angles.length - 1;
  profile.forEach((a, i) => {
    const next = (i + 1) % profile.length;
    const b = profile[next] ?? a;
    const n = normals[i];
    const pa = points[i];
    const pb = points[next];
    if (!n || !pa || !pb || (a[turn.radial] <= 0 && b[turn.radial] <= 0)) return;
    for (let k = 0; k < steps; k += 1) {
      const a0 = turn.angles[k] ?? 0;
      const a1 = turn.angles[k + 1] ?? 0;
      const outward = turn.normal(n.edge, (a0 + a1) / 2);
      const [qa, qb, qc, qd] = [pa[k], pa[k + 1], pb[k + 1], pb[k]];
      if (!qa || !qb || !qc || !qd) continue;
      const quad: Corner[] = [
        { p: qa, n: turn.normal(n.start, a0) },
        { p: qb, n: turn.normal(n.start, a1) },
        { p: qc, n: turn.normal(n.end, a1) },
        { p: qd, n: turn.normal(n.end, a0) },
      ];
      for (const triangle of [[0, 1, 2], [0, 2, 3]]) {
        let polygon = triangle.map((j) => quad[j]).filter((corner): corner is Corner => corner !== undefined);
        for (const bound of frame.bounds) polygon = clip(polygon, bound);
        const [first] = polygon;
        if (!first) continue;
        for (let j = 1; j + 1 < polygon.length; j += 1) {
          const second = polygon[j];
          const third = polygon[j + 1];
          if (second && third) writer.triangle([first.p, second.p, third.p], [first.n, second.n, third.n], outward);
        }
      }
    }
  });
}

function glassOf(kind: LensKind): BufferGeometry {
  const frame = frameOf(kind);
  const positions: number[] = [];
  const normals: number[] = [];
  const parts: number[] = [];
  for (const ring of ringsOf(frame.section)) {
    const [start, set] = lensRingArrival[ring.id] ?? [0, 0];
    const seed = seedOf(ring.id);
    const writer = new ShapeWriter((p, n) => {
      positions.push(p.x, p.y + lens.focus, p.z);
      normals.push(n.x, n.y, n.z);
      parts.push(start, set, seed, ring.id);
    });
    addRing(writer, ring, frame);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("aPart", new Float32BufferAttribute(parts, 4));
  geometry.computeBoundingSphere();
  return geometry;
}

export type LensGlass = Readonly<Record<LensKind, BufferGeometry>>;

export function createLensGlass(): LensGlass {
  return { panel: glassOf("panel"), back: glassOf("back") };
}
