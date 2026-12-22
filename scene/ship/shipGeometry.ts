import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Matrix4, Vector3 } from "three";
import { hullBreadth, hullDeck, shipHull } from "@/lib/lighthouse/ship";
import type { ProfilePoint } from "@/lib/lighthouse/solids";
import { addCylinder, addRevolved, addSlab, addSphere, outlineNormals, ShapeWriter } from "@/scene/tower/shapeGeometry";

/**
 * Landfall's ship as one merged geometry in her own frame (lib/lighthouse/ship.ts: x to starboard, y up from still water,
 * z aft), as far as the visitor sees her from the port rail: the deck, its waterways and margin planks, both bulwarks on
 * their flanged stays under a rounded cap rail, the stem with its breasthook and jackstaff, a mooring bollard with its
 * fairlead, and a coil of rope on a pin rail. Every vertex carries its material and a number of its piece's own (aPiece)
 * and a place on it (aGrain): along and across the grain for wood, along the rail and over the deck for plating, along
 * and round for rope.
 *
 * Along a bulwark places are given by arc, metres along the rail's line from the stem.
 */

/** Material numbers in aPiece.x, as scene/ship/Ship.tsx reads them. */
export const shipMaterials = { plating: 0, paint: 1, cap: 2, timber: 3, deck: 4, iron: 5, rope: 6 } as const;

/** The cap rail's section, how far it reaches inboard of the rail's line, and the bulwark's plate. */
export const shipRail = { width: 0.26, thickness: 0.08, plate: 0.03 } as const;
const capUnder = shipHull.rail - shipRail.thickness;
const plateHalf = shipRail.plate / 2;

/** The bulwark's stays: a web with a flange on its inner edge, one every `every` metres of arc, the first at `first`. */
export const shipStay = {
  every: 1.5,
  first: 0.75,
  web: 0.014,
  flange: { width: 0.07, thickness: 0.012 },
  /** How deep the web stands inboard of the plate: at its waist, more at its foot and a little more under the cap. */
  waist: 0.07,
  foot: { more: 0.1, from: 0.06, to: 0.55 },
  head: { more: 0.035, from: 0.82, to: 1.02 },
} as const;

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};

/** The stay's depth inboard of the plate at a height over the deck; Ship.tsx has the same in GLSL for its shadow. */
function stayDepth(over: number): number {
  const { waist, foot, head } = shipStay;
  return waist + foot.more * (1 - smooth(foot.from, foot.to, over)) + head.more * smooth(head.from, head.to, over);
}

/** At the bulwark's foot: a painted waterway, then the teak margin plank the deck's planks end on; distances inboard of the plate. */
export const shipMargin = { waterway: 0.18, plank: 0.21, rise: 0.035 } as const;

/** The middle of the bay between two stays, counted from the stem. */
const bay = (index: number) => shipStay.first + shipStay.every * (index + 0.5);

/** The pin rail with the coil, port side: a board across a bay, its pins, and the coil's hang; distances inboard of the plate. */
export const shipPins = {
  arc: bay(8),
  half: 0.79,
  inboard: [0.071, 0.175],
  heights: [0.7, 0.745],
  coil: { arc: bay(8) + 0.12, inboard: 0.225, top: 0.83, length: 0.5, half: 0.12 },
} as const;

/** The mooring bollard on the port side of the deck and the fairlead in the bulwark beside it. */
export const shipBollard = { arc: bay(6), inboard: 0.72, posts: 0.24, radius: 0.105, head: 0.14, height: 0.46, base: { half: 0.46, across: 0.17, thickness: 0.05 } } as const;
const fairlead = { arc: bay(6), over: 0.46, half: [0.2, 0.125], ring: 0.042, flange: 0.085, proud: 0.014 } as const;

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const up: Readonly<Vector3> = v(0, 1, 0);

/** Arc along the rail's line against metres behind the stem, tabulated once. */
const arcTable = (() => {
  const step = 0.02;
  const end = shipHull.stem + shipHull.aft;
  const arcs = [0];
  for (let k = 1; k * step <= end + 1e-9; k += 1) {
    arcs.push((arcs[k - 1] ?? 0) + Math.hypot(step, hullBreadth(k * step) - hullBreadth((k - 1) * step)));
  }
  return { step, arcs, length: arcs[arcs.length - 1] ?? 0 };
})();

function aftAt(arc: number): number {
  const { step, arcs } = arcTable;
  let low = 0;
  let high = arcs.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((arcs[middle] ?? 0) <= arc) low = middle;
    else high = middle;
  }
  const a = arcs[low] ?? 0;
  const b = arcs[high] ?? a;
  return step * (low + Math.min(Math.max((arc - a) / (b - a || 1), 0), 1));
}

/** Places along the rail, metres of arc: close in the round of the bow, every stay's among them. */
const stations: readonly number[] = (() => {
  const out: number[] = [];
  for (let k = 0; k * 0.125 < arcTable.length; k += 1) if (k * 0.125 < 4 || k % 2 === 0) out.push(k * 0.125);
  out.push(arcTable.length);
  return out;
})();

/** The bulwark that a bay's plate with the fairlead's opening takes the place of. */
const fairleadBay = [fairlead.arc - shipStay.every / 2, fairlead.arc + shipStay.every / 2] as const;

type RailPlace = { readonly point: Readonly<Vector3>; readonly out: Readonly<Vector3> };

/** One side's rail line, on deck height, and the level unit vector outboard of it; side −1 port, 1 starboard. */
function railLine(arc: number, side: number): { point: Vector3; out: Vector3 } {
  const aft = aftAt(arc);
  const step = 0.01;
  const before = Math.max(aft - step, 0);
  const slope = (hullBreadth(aft + step) - hullBreadth(before)) / (aft + step - before);
  return { point: v(side * hullBreadth(aft), hullDeck(aft), aft - shipHull.stem), out: v(side, 0, -slope).normalize() };
}

/** A frame at a place on the rail's line or inboard of it: x inboard, y up, z along the rail (aft on the port side), its origin on the deck's height. */
function railFrame(arc: number, side: number, inboard: number): Matrix4 {
  const { point, out } = railLine(arc, side);
  const inward = out.clone().negate();
  return new Matrix4().makeBasis(inward, up, new Vector3().crossVectors(inward, up)).setPosition(point.addScaledVector(inward, inboard));
}

/** A rectangle with rounded corners as an outline. */
function rounded(low: ProfilePoint, high: ProfilePoint, radius: number, steps: number): readonly ProfilePoint[] {
  const corners = [
    [high[0] - radius, low[1] + radius, -90],
    [high[0] - radius, high[1] - radius, 0],
    [low[0] + radius, high[1] - radius, 90],
    [low[0] + radius, low[1] + radius, 180],
  ] as const;
  return corners.flatMap(([x, y, from]) =>
    Array.from({ length: steps + 1 }, (_, k) => {
      const angle = ((from + (90 * k) / steps) * Math.PI) / 180;
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)] as const;
    }),
  );
}

const box = (low: ProfilePoint, high: ProfilePoint): readonly ProfilePoint[] => [low, [high[0], low[1]], high, [low[0], high[1]]];

/** The length round an outline up to each of its points, and once round. */
function lengthsRound(outline: readonly ProfilePoint[]): number[] {
  const out = [0];
  outline.forEach((p, k) => {
    const q = outline[(k + 1) % outline.length] ?? p;
    out.push((out[k] ?? 0) + Math.hypot(q[0] - p[0], q[1] - p[1]));
  });
  return out;
}

type Attributes = { positions: number[]; normals: number[]; pieces: number[]; grains: number[] };
type Grain = readonly [along: number, across: number];

/** A corner that carries its place on its piece, for surfaces whose place does not follow from the point alone. */
class PlacedCorner extends Vector3 {
  readonly along: number;
  readonly across: number;

  constructor(point: Readonly<Vector3>, along: number, across: number) {
    super(point.x, point.y, point.z);
    this.along = along;
    this.across = across;
  }
}

class HullWriter {
  readonly attributes: Attributes = { positions: [], normals: [], pieces: [], grains: [] };

  /** A writer for one piece in a frame of its own; `grain` gives a point of that frame its place on the piece. */
  piece(material: number, seed: number, grain: (p: Vector3) => Grain = () => [0, 0], frame = new Matrix4()): ShapeWriter {
    const { positions, normals, pieces, grains } = this.attributes;
    const at = new Vector3();
    const facing = new Vector3();
    return new ShapeWriter((p, n) => {
      at.copy(p).applyMatrix4(frame);
      facing.copy(n).transformDirection(frame);
      positions.push(at.x, at.y, at.z);
      normals.push(facing.x, facing.y, facing.z);
      pieces.push(material, seed);
      if (p instanceof PlacedCorner) grains.push(p.along, p.across);
      else grains.push(...grain(p));
    });
  }

  /**
   * An outline carried along one side's rail line between two arcs: its first coordinate outboard of the line, its second
   * over the deck. Its places are the arc and `across`, of a point and the length round the outline up to it. At the stem
   * each point stops where it meets the middle line, so the two sides meet in a mitre.
   */
  sweep(
    writer: ShapeWriter,
    side: number,
    outline: readonly ProfilePoint[],
    across: (p: ProfilePoint, round: number) => number,
    from = 0,
    to = Number.POSITIVE_INFINITY,
  ): void {
    const faces = outlineNormals(outline);
    const round = lengthsRound(outline);
    const span = stations.filter((arc) => arc >= from && arc <= to);
    // A station's place is asked for by every corner of its section.
    const known = new Map<number, RailPlace>();
    const line = (arc: number): RailPlace => {
      const found = known.get(arc) ?? railLine(arc, side);
      known.set(arc, found);
      return found;
    };
    const abreast = (arc: number, outboard: number) => {
      const { point, out } = line(arc);
      return point.clone().addScaledVector(out, outboard);
    };
    const meets = outline.map(([outboard]) => {
      if (abreast(0, outboard).x * side >= 0) return 0;
      let low = 0;
      let high = 2;
      for (let i = 0; i < 30; i += 1) {
        const middle = (low + high) / 2;
        if (abreast(middle, outboard).x * side < 0) low = middle;
        else high = middle;
      }
      return high;
    });
    const place = (arc: number, k: number, length: number) => {
      const p = outline[k] ?? [0, 0];
      const held = Math.max(arc, meets[k] ?? 0);
      const point = abreast(held, p[0]);
      point.y += p[1];
      return new PlacedCorner(point, held, across(p, length));
    };
    const turned = (arc: number, normal: { x: number; y: number }) => {
      return line(arc).out.clone().multiplyScalar(normal.x).setY(normal.y).normalize();
    };
    for (let i = 1; i < span.length; i += 1) {
      const a = span[i - 1] ?? 0;
      const b = span[i] ?? a;
      faces.forEach((face, k) => {
        const next = (k + 1) % outline.length;
        const [start, end] = [round[k] ?? 0, round[k + 1] ?? 0];
        writer.quad(
          place(a, k, start), place(b, k, start), place(b, next, end), place(a, next, end),
          turned(a, face.start), turned(b, face.start), turned(b, face.end), turned(a, face.end),
          turned((a + b) / 2, face.edge),
        );
      });
    }
  }

  /** A round line of this radius through points, its places the length along it and the angle round it. */
  tube(writer: ShapeWriter, points: readonly Vector3[], radius: number, sides: number, closed = false): void {
    const count = points.length;
    const at = (i: number) => points[closed ? (i + count) % count : Math.min(Math.max(i, 0), count - 1)] ?? up;
    const rings: { centre: Vector3; normals: Vector3[]; along: number }[] = [];
    const u = new Vector3();
    let along = 0;
    for (let i = 0; i <= (closed ? count : count - 1); i += 1) {
      const centre = at(i);
      const axis = at(i + 1).clone().sub(at(i - 1)).normalize();
      if (i === 0) u.crossVectors(axis, Math.abs(axis.y) < 0.9 ? up : v(1, 0, 0));
      u.addScaledVector(axis, -u.dot(axis)).normalize();
      const w = new Vector3().crossVectors(axis, u);
      if (i > 0) along += centre.distanceTo(at(i - 1));
      const normals = Array.from({ length: sides + 1 }, (_, k) => {
        const angle = (2 * Math.PI * k) / sides;
        return u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(w, Math.sin(angle));
      });
      rings.push({ centre, normals, along });
    }
    const corner = (ring: { centre: Vector3; normals: Vector3[]; along: number }, k: number) =>
      new PlacedCorner(ring.centre.clone().addScaledVector(ring.normals[k] ?? up, radius), ring.along, (2 * Math.PI * k) / sides);
    for (let i = 1; i < rings.length; i += 1) {
      const a = rings[i - 1];
      const b = rings[i];
      if (!a || !b) continue;
      for (let k = 0; k < sides; k += 1) {
        const [n00, n01, n11, n10] = [a.normals[k] ?? up, a.normals[k + 1] ?? up, b.normals[k + 1] ?? up, b.normals[k] ?? up];
        writer.quad(corner(a, k), corner(a, k + 1), corner(b, k + 1), corner(b, k), n00, n01, n11, n10, n00.clone().add(n01).add(n11).add(n10));
      }
    }
  }

  /** A solid on an outline in plan (x, z) between two heights, its upper edge rounded over; `at` places its points. */
  block(writer: ShapeWriter, outline: readonly ProfilePoint[], low: number, high: number, round: number, at: (p: ProfilePoint, y: number) => Vector3): void {
    const normals = outlineNormals(outline);
    const count = outline.length;
    const inset = outline.map((p, k) => {
      const n = normals[k]?.edge;
      const m = normals[(k + count - 1) % count]?.edge;
      if (!n || !m) return p;
      const share = round / Math.max(1 + n.dot(m), 0.5);
      return [p[0] - (n.x + m.x) * share, p[1] - (n.y + m.y) * share] as const;
    });
    const level = (n: { x: number; y: number }) => v(n.x, 0, n.y);
    outline.forEach((a, k) => {
      const next = (k + 1) % count;
      const [b, ia, ib, n] = [outline[next], inset[k], inset[next], normals[k]];
      if (!b || !ia || !ib || !n) return;
      const [start, end, edge] = [level(n.start), level(n.end), level(n.edge)];
      writer.quad(at(a, low), at(b, low), at(b, high - round), at(a, high - round), start, end, end, start, edge);
      writer.quad(at(a, high - round), at(b, high - round), at(ib, high), at(ia, high), start, end, up, up, edge.clone().add(up));
    });
    writer.polygon(inset, (p) => at(p, high), up);
    writer.polygon(outline, (p) => at(p, low), v(0, -1, 0));
  }
}

const capOutline = rounded([-shipRail.width / 2, capUnder], [shipRail.width / 2, shipHull.rail], 0.03, 5);
/** The length round the cap's outline where the middle of its top lies: places across the cap run from there, outboard positive. */
const capMiddle = (() => {
  const round = lengthsRound(capOutline);
  const k = capOutline.findIndex((p, i) => p[0] > 0 && (capOutline[i + 1]?.[0] ?? 1) < 0 && p[1] > capUnder + 0.05);
  return (round[k] ?? 0) + (capOutline[k]?.[0] ?? 0);
})();

/** The deck between the two rail lines, crowned to one curve, so it lies flat where the bow is narrow. */
function addDeck(hull: HullWriter): void {
  const writer = hull.piece(shipMaterials.deck, 0);
  const across = 10;
  const crown = shipHull.camber / shipHull.halfBreadth ** 2;
  const at = (aft: number, k: number) => {
    const breadth = Math.max(hullBreadth(aft), 1e-4);
    const x = breadth * ((2 * k) / across - 1);
    return v(x, hullDeck(aft) + crown * (breadth * breadth - x * x), aft - shipHull.stem);
  };
  const normal = (aft: number, k: number) => {
    const rise = (hullDeck(aft + 0.05) - hullDeck(aft)) / 0.05;
    return v(2 * crown * at(aft, k).x, 1, -rise).normalize();
  };
  for (let i = 1; i < stations.length; i += 1) {
    const a = aftAt(stations[i - 1] ?? 0);
    const b = aftAt(stations[i] ?? 0);
    for (let k = 0; k < across; k += 1) {
      writer.quad(at(a, k), at(a, k + 1), at(b, k + 1), at(b, k), normal(a, k), normal(a, k + 1), normal(b, k + 1), normal(b, k), up);
    }
  }
}

/** One side's cap rail, plating, waterway and margin plank. */
function addBulwark(hull: HullWriter, side: number): void {
  hull.sweep(hull.piece(shipMaterials.cap, 0.35 + 0.2 * side), side, capOutline, (_, round) => capMiddle - round);

  const plating = hull.piece(shipMaterials.plating, 0.5 + 0.1 * side);
  const over = (p: ProfilePoint) => p[1];
  const plate = box([-plateHalf, -0.02], [plateHalf, capUnder]);
  if (side < 0) {
    hull.sweep(plating, side, plate, over, 0, fairleadBay[0]);
    hull.sweep(plating, side, plate, over, fairleadBay[1]);
  } else hull.sweep(plating, side, plate, over);

  const paint = hull.piece(shipMaterials.paint, 0.6 + 0.1 * side);
  hull.sweep(paint, side, box([-0.1, -shipHull.deck - shipHull.sheer - 1], [plateHalf, -0.02]), over);
  // The angle that joins the plate to the cap, and the waterway with the angle at the plate's foot.
  hull.sweep(paint, side, box([-plateHalf - 0.06, capUnder - 0.01], [-plateHalf, capUnder]), over);
  const inboard = -plateHalf - shipMargin.waterway;
  hull.sweep(paint, side, [[inboard, -0.02], [-plateHalf, -0.02], [-plateHalf, 0.075], [-plateHalf - 0.012, 0.075], [-plateHalf - 0.012, 0.03], [-plateHalf - 0.02, 0.021], [-plateHalf - 0.035, 0.014], [inboard, 0.014]], over);
  hull.sweep(hull.piece(shipMaterials.timber, 0.55 + 0.15 * side), side, rounded([inboard - shipMargin.plank, -0.03], [inboard, shipMargin.rise], 0.01, 2), (_, round) => round);
}

/** The bulwark's stays on one side. */
function addStays(hull: HullWriter, side: number): void {
  const heights = Array.from({ length: 24 }, (_, k) => (capUnder * k) / 23);
  const { thickness, width } = shipStay.flange;
  const edge = heights.map((y): ProfilePoint => [stayDepth(y) - thickness, y]);
  const web: readonly ProfilePoint[] = [[0, 0], ...edge, [0, capUnder]];
  const flange: readonly ProfilePoint[] = [...edge, ...heights.map((y): ProfilePoint => [stayDepth(y), y]).reverse()];
  const palm = box([0, 0.012], [stayDepth(0) + 0.005, 0.026]);
  for (let id = 0, arc: number = shipStay.first; arc < arcTable.length; arc += shipStay.every, id += 1) {
    const writer = hull.piece(shipMaterials.paint, (id * 0.37 + side * 0.11 + 1) % 1, (p) => [p.z, p.y], railFrame(arc, side, plateHalf));
    addSlab(writer, { kind: "slab", outline: web, angle: 0, thickness: shipStay.web });
    addSlab(writer, { kind: "slab", outline: flange, angle: 0, thickness: width });
    addSlab(writer, { kind: "slab", outline: palm, angle: 0, thickness: width + 0.05 });
  }
}

/** The bow: the stem's bar inside the plating, the breasthook that ties the two cap rails, and the jackstaff stepped on it. */
function addStem(hull: HullWriter): void {
  const bar = hull.piece(shipMaterials.paint, 0.5, (p) => [p.x, p.y]);
  const [fore, aft] = [-shipHull.stem - 0.1, -shipHull.stem + 0.28];
  hull.block(bar, [[-0.07, fore], [0.07, fore], [0.07, aft], [-0.07, aft]], -1, hullDeck(0) + capUnder, 0.01, ([x, z], y) => v(x, y, z));

  const reach = 1.05;
  const lap = shipRail.width / 2 + 0.012;
  const edge = (arc: number, side: number, outboard: number): ProfilePoint => {
    const { point, out } = railLine(arc, side);
    point.addScaledVector(out, outboard);
    return [point.x, point.z];
  };
  const arcs = Array.from({ length: 8 }, (_, k) => (reach * k) / 7);
  const first = edge(0, 1, lap);
  // The nose is an arc about the middle line that takes the outer edges on where they leave the stem.
  const { out } = railLine(0, 1);
  const centre = first[1] - (out.z / out.x) * first[0];
  const radius = first[0] / out.x;
  const open = Math.atan2(out.x, -out.z);
  const nose = Array.from({ length: 11 }, (_, k): ProfilePoint => {
    const angle = open - (2 * open * (k + 1)) / 12;
    return [radius * Math.sin(angle), centre - radius * Math.cos(angle)];
  });
  const inner = edge(reach, 1, -lap);
  const hollow = Array.from({ length: 11 }, (_, k): ProfilePoint => {
    const u = -1 + (2 * k) / 10;
    return [u * inner[0], inner[1] - 0.32 * (1 - u * u)];
  });
  const outline = [...arcs.map((arc) => edge(arc, 1, lap)).reverse(), ...nose, ...arcs.map((arc) => edge(arc, -1, lap)), ...hollow];
  const hook = hull.piece(shipMaterials.timber, 0.62, (p) => [p.x, p.z]);
  const top = shipHull.rail + 0.028;
  hull.block(hook, outline, capUnder - 0.012, top, 0.016, ([x, z], y) => v(x, hullDeck(Math.max(z + shipHull.stem, 0)) + y, z));

  const staff = { aft: 0.12, height: 2.7, foot: 0.03, head: 0.017 } as const;
  const foot = new Matrix4().makeTranslation(0, hullDeck(staff.aft) + top, staff.aft - shipHull.stem);
  const turn = [0, 2 * Math.PI] as const;
  const wood = hull.piece(shipMaterials.timber, 0.2, (p) => [p.y, Math.atan2(p.z, p.x) * staff.foot], foot);
  addRevolved(wood, { kind: "revolved", profile: [[0, 0], [staff.foot, 0], [staff.head, staff.height], [0, staff.height]], angles: turn });
  const iron = hull.piece(shipMaterials.iron, 0.3, () => [0, 0], foot);
  addRevolved(iron, { kind: "revolved", profile: [[0, 0], [0.085, 0], [0.085, 0.014], [0.05, 0.02], [0.043, 0.05], [0.043, 0.19], [0.036, 0.2], [0, 0.2]], angles: turn });
  addSphere(iron, { kind: "sphere", centre: [0, staff.height + 0.03, 0], radius: 0.042 });
}

/** Where the bollard stands: a frame on the deck's surface there, x inboard and z along the rail. */
function bollardFrame(): Matrix4 {
  const { arc, inboard } = shipBollard;
  const aft = aftAt(arc);
  const breadth = hullBreadth(aft);
  const crown = shipHull.camber / shipHull.halfBreadth ** 2;
  const [x, y, z, at] = [v(0, 0, 0), v(0, 0, 0), v(0, 0, 0), v(0, 0, 0)];
  const frame = railFrame(arc, -1, inboard);
  frame.extractBasis(x, y, z);
  at.setFromMatrixPosition(frame).setY(hullDeck(aft) + crown * (breadth * breadth - (breadth - inboard) ** 2));
  z.setY((hullDeck(aft + 0.1) - hullDeck(aft)) / 0.1).normalize();
  return frame.makeBasis(x, y.crossVectors(z, x), z).setPosition(at);
}

/** The bollard's middle and the way its posts stand from it, for its shadow. */
export function bollardPlace(): { middle: Vector3; along: Vector3 } {
  const frame = bollardFrame();
  return { middle: new Vector3().setFromMatrixPosition(frame), along: new Vector3().setFromMatrixColumn(frame, 2).setY(0).normalize() };
}

/** The bollard's bedplate and its two posts, waisted under their heads. */
function addBollard(hull: HullWriter): void {
  const { posts, radius, head, height, base } = shipBollard;
  const frame = bollardFrame();
  const iron = (place = new Matrix4()) => hull.piece(shipMaterials.iron, 0.7, (p) => [p.x, p.y], frame.clone().multiply(place));
  hull.block(iron(), rounded([-base.across, -base.half], [base.across, base.half], 0.06, 5), -0.05, base.thickness, 0.012, (p, h) => v(p[0], h, p[1]));
  for (const end of [-1, 1]) {
    const post = iron(new Matrix4().makeTranslation(0, base.thickness, end * posts));
    const rise = height - base.thickness;
    const profile: readonly ProfilePoint[] = [
      [0, 0], [radius + 0.045, 0], [radius + 0.045, 0.018], [radius + 0.018, 0.03], [radius + 0.004, 0.055], [radius - 0.004, 0.11], [radius - 0.006, 0.2],
      [radius, rise - 0.115], [radius + 0.012, rise - 0.09], [head - 0.008, rise - 0.072], [head, rise - 0.055], [head, rise - 0.04], [head - 0.01, rise - 0.022], [head - 0.04, rise - 0.008], [0, rise],
    ];
    addRevolved(post, { kind: "revolved", profile, angles: [0, 2 * Math.PI] });
    for (const across of [-1, 1]) {
      const [bx, bz] = [across * (base.across - 0.045), end * (base.half - 0.05)];
      addCylinder(iron(), { kind: "cylinder", from: [bx, base.thickness - 0.01, bz], to: [bx, base.thickness + 0.016, bz], radius: 0.017 });
    }
  }
}

/** The bay of plating the fairlead opens, on the port side, and the fairlead's casting round the opening. */
function addFairlead(hull: HullWriter): void {
  const [halfAlong, halfOver] = fairlead.half;
  const [from, to] = fairleadBay;
  /** A squarish oval: a superellipse of this power. */
  const squareness = 2.6;
  const oval = (angle: number, grow = 0): ProfilePoint => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [Math.sign(c) * Math.abs(c) ** (2 / squareness) * (halfAlong + grow), Math.sign(s) * Math.abs(s) ** (2 / squareness) * (halfOver + grow)];
  };
  const bounds = { along: shipStay.every / 2, low: -0.02 - fairlead.over, high: capUnder - fairlead.over };
  /** Where a ray from the opening's middle through a point meets the bay's edge. */
  const outward = ([s, h]: ProfilePoint): ProfilePoint => {
    const reach = Math.min(s === 0 ? Infinity : bounds.along / Math.abs(s), h === 0 ? Infinity : (h > 0 ? bounds.high : bounds.low) / h);
    return [s * reach, h * reach];
  };
  const corners = [bounds.high, bounds.low].flatMap((h) => [-bounds.along, bounds.along].map((s): ProfilePoint => [s, h]));
  /** The opening's edge on the ray through a point. */
  const onOval = ([s, h]: ProfilePoint): ProfilePoint => {
    const share = (Math.abs(s / halfAlong) ** squareness + Math.abs(h / halfOver) ** squareness) ** (-1 / squareness);
    return [s * share, h * share];
  };
  const spokes = [
    ...Array.from({ length: 64 }, (_, k) => oval((2 * Math.PI * k) / 64)).map((inner) => ({ inner, outer: outward(inner) })),
    ...corners.map((outer) => ({ inner: onOval(outer), outer })),
  ].sort((a, b) => Math.atan2(a.outer[1], a.outer[0]) - Math.atan2(b.outer[1], b.outer[0]));

  const plating = hull.piece(shipMaterials.plating, 0.4);
  const rings = 3;
  for (const face of [-1, 1]) {
    const at = (spoke: { inner: ProfilePoint; outer: ProfilePoint }, k: number) => {
      const t = k / rings;
      const s = Math.min(Math.max(fairlead.arc + spoke.inner[0] + (spoke.outer[0] - spoke.inner[0]) * t, from), to);
      const h = fairlead.over + spoke.inner[1] + (spoke.outer[1] - spoke.inner[1]) * t;
      const { point, out } = railLine(s, -1);
      point.addScaledVector(out, face * plateHalf);
      point.y += h;
      return { point: new PlacedCorner(point, s, h), normal: out.multiplyScalar(face) };
    };
    spokes.forEach((a, i) => {
      const b = spokes[(i + 1) % spokes.length] ?? a;
      for (let k = 0; k < rings; k += 1) {
        const [p, q, r, s] = [at(a, k), at(b, k), at(b, k + 1), at(a, k + 1)];
        plating.quad(p.point, q.point, r.point, s.point, p.normal, q.normal, r.normal, s.normal, p.normal);
      }
    });
  }

  // The casting: a rounded lip through the plate and a flange bolted to it, in a frame at the opening's middle.
  const frame = railFrame(fairlead.arc, -1, 0).multiply(new Matrix4().makeTranslation(0, fairlead.over, 0));
  const iron = hull.piece(shipMaterials.iron, 0.45, (p) => [p.z, p.y], frame);
  const lip = Array.from({ length: 64 }, (_, k) => oval((2 * Math.PI * k) / 64));
  hull.tube(iron, lip.map(([s, h]) => v(0, h, s)), fairlead.ring, 12, true);
  const inside = plateHalf + fairlead.proud;
  const inward = v(1, 0, 0);
  lip.forEach((_, k) => {
    const a = (2 * Math.PI * k) / 64;
    const b = (2 * Math.PI * (k + 1)) / 64;
    const [a0, b0, a1, b1] = [oval(a), oval(b), oval(a, fairlead.flange), oval(b, fairlead.flange)];
    const p = ([s, h]: ProfilePoint, depth: number) => v(depth, h, s);
    iron.flat(p(a0, inside), p(b0, inside), p(b1, inside), p(a1, inside), inward);
    const side = v(0, a1[1] + b1[1], a1[0] + b1[0]).normalize();
    iron.flat(p(a1, inside), p(b1, inside), p(b1, plateHalf - 0.005), p(a1, plateHalf - 0.005), side);
  });
  for (let k = 0; k < 10; k += 1) {
    const [s, h] = oval((2 * Math.PI * (k + 0.5)) / 10, fairlead.flange - 0.024);
    addSphere(iron, { kind: "sphere", centre: [inside, h, s], radius: 0.0125 });
  }
}

/** The pin rail between two stays near the visitor, its belaying pins, and a coil of rope hung on the middle one. */
function addPins(hull: HullWriter): void {
  const { arc, half, inboard, heights, coil } = shipPins;
  const frame = railFrame(arc, -1, plateHalf);
  const board = hull.piece(shipMaterials.timber, 0.78, (p) => [p.z, p.x + p.y], frame);
  hull.block(board, rounded([inboard[0], -half], [inboard[1], half], 0.02, 4), heights[0], heights[1], 0.01, (p, y) => v(p[0], y, p[1]));

  const middle = (inboard[0] + inboard[1]) / 2;
  const profile: readonly ProfilePoint[] = [
    [0, -0.24], [0.009, -0.235], [0.0125, -0.05], [0.0125, 0], [0.02, 0.001], [0.021, 0.012], [0.0155, 0.03], [0.0165, 0.07], [0.0205, 0.11], [0.019, 0.135], [0.011, 0.15], [0, 0.153],
  ];
  const hung = coil.arc - arc;
  for (const along of [hung - 0.42, hung, hung + 0.42]) {
    const pin = hull.piece(shipMaterials.timber, 0.15 + 0.3 * Math.abs(along), (p) => [p.y, 0.02 * Math.atan2(p.z, p.x)], frame.clone().multiply(new Matrix4().makeTranslation(middle, heights[1], along)));
    addRevolved(pin, { kind: "revolved", profile, angles: [0, 2 * Math.PI] });
  }

  // The coil: long loops gathered at the top, each a little off the last, then two turns round its neck.
  const radius = 0.0115;
  const loops = 11;
  const per = 48;
  const wander = (k: number, seed: number) => Math.sin(k * 2.399 + seed) * 0.6 + Math.sin(k * 5.13 + 1.7 * seed) * 0.4;
  const eased = (k: number, seed: number) => {
    const whole = Math.floor(k);
    const t = smooth(0, 1, k - whole);
    return wander(whole, seed) * (1 - t) + wander(whole + 1, seed) * t;
  };
  const rope = hull.piece(shipMaterials.rope, 0.3, () => [0, 0], frame.clone().multiply(new Matrix4().makeTranslation(0, 0, hung)));
  const path = Array.from({ length: loops * per + 1 }, (_, i) => {
    const turn = i / per;
    const angle = 2 * Math.PI * turn;
    const down = (1 - Math.cos(angle)) / 2;
    const length = coil.length * (1 + 0.07 * eased(turn, 1));
    const wide = coil.half * (1 + 0.16 * eased(turn, 2.3)) * (0.3 + 0.7 * down ** 0.8);
    const layer = ((turn * 0.618) % 1) - 0.5;
    const depth = coil.inboard + 0.052 * layer * (0.75 + 0.5 * down) + 0.012 * eased(turn, 4.1) - 0.035 * down;
    return v(depth, coil.top - length * down + 0.012 * eased(turn, 3.2), wide * Math.sin(angle) + 0.012 * eased(turn, 5.7));
  });
  hull.tube(rope, path, radius, 8);
  const neck = coil.top - 0.15;
  const wraps = Array.from({ length: 3 * 28 + 1 }, (_, i) => {
    const angle = (2 * Math.PI * i) / 28;
    return v(coil.inboard - 0.006 + 0.052 * Math.cos(angle), neck - 0.0245 * (i / 28) + 0.008 * Math.sin(angle), 0.082 * Math.sin(angle));
  });
  hull.tube(rope, wraps, radius, 8);
  // Its bight comes up out of the turns, over the coil's top and round behind the pin.
  const strand: readonly (readonly [number, number, number])[] = [
    [coil.inboard + 0.052, neck - 0.05, 0.016], [coil.inboard + 0.058, coil.top - 0.05, 0.02], [coil.inboard + 0.03, coil.top + 0.045, 0.025],
    [coil.inboard - 0.035, coil.top + 0.05, 0.03], [middle + 0.012, heights[1] + 0.055, 0.032], [middle - 0.022, heights[1] + 0.034, 0.022],
  ];
  const bight = [...strand.map(([x, y, z]) => v(x, y, z)), v(middle - 0.031, heights[1] + 0.03, 0), ...strand.map(([x, y, z]) => v(x, y, -z)).reverse()];
  hull.tube(rope, new CatmullRomCurve3(bight).getPoints(64), radius, 8);
}

export function createShip(): BufferGeometry {
  const hull = new HullWriter();
  addDeck(hull);
  for (const side of [-1, 1]) {
    addBulwark(hull, side);
    addStays(hull, side);
  }
  addStem(hull);
  addBollard(hull);
  addFairlead(hull);
  addPins(hull);
  const { positions, normals, pieces, grains } = hull.attributes;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("aPiece", new Float32BufferAttribute(pieces, 2));
  geometry.setAttribute("aGrain", new Float32BufferAttribute(grains, 2));
  return geometry;
}
