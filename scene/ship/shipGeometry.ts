import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { hullBreadth, hullDeck, shipHull } from "@/lib/lighthouse/ship";
import { outlineNormals, ShapeWriter } from "@/scene/tower/shapeGeometry";

/**
 * Landfall's ship as one merged geometry in her own frame (lib/lighthouse/ship.ts: x to starboard, y up from still water,
 * z aft), as far as the visitor sees her from the port rail: the deck with its margin planks, both bulwarks on their
 * stanchions under a rounded cap rail, the hull's side below them and the stem. Every vertex carries its material and a
 * number of its piece's own (aPiece) and where it lies along and across the grain (aGrain).
 */

/** Material numbers in aPiece.x, as scene/ship/Ship.tsx reads them. */
export const shipMaterials = { paint: 0, teak: 1, deck: 2 } as const;

/** The cap rail's section, how far it reaches inboard of the rail's line, and the bulwark's plate. */
export const shipRail = { width: 0.26, thickness: 0.08, plate: 0.03 } as const;
const cornerRadius = 0.034;
const cornerSteps = 5;
const stanchion = { every: 1.5, along: 0.08, deep: 0.13 } as const;
const margin = { width: 0.24, rise: 0.035 } as const;

/** Stations along the hull, metres behind the stem: close in the round of the bow. */
const stations: readonly number[] = (() => {
  const out: number[] = [];
  const end = shipHull.stem + shipHull.aft;
  for (let aft = 0; aft < end; aft += aft < 4 ? 0.1 : 0.25) out.push(aft);
  out.push(end);
  return out;
})();

type Attributes = { positions: number[]; normals: number[]; pieces: number[]; grains: number[] };

/** One side's rail line at a station, on deck height, and the level unit vector outboard of it; side −1 port, 1 starboard. */
function railLine(aft: number, side: number): { point: Vector3; out: Vector3 } {
  const step = 0.01;
  const slope = (hullBreadth(aft + step) - hullBreadth(Math.max(aft - step, 0))) / (aft + step - Math.max(aft - step, 0));
  const out = new Vector3(side, 0, -slope).normalize();
  return { point: new Vector3(side * hullBreadth(aft), hullDeck(aft), aft - shipHull.stem), out };
}

class HullWriter {
  readonly attributes: Attributes = { positions: [], normals: [], pieces: [], grains: [] };

  /** A writer for one piece; `grain` places a point along and across its grain. */
  piece(material: number, seed: number, grain: (p: Vector3) => readonly [along: number, across: number]): ShapeWriter {
    const { positions, normals, pieces, grains } = this.attributes;
    return new ShapeWriter((p, n) => {
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
      pieces.push(material, seed);
      grains.push(...grain(p));
    });
  }

  /**
   * An outline carried along one side's rail line from station `from` to `to`: its first coordinate outboard of the line,
   * its second over the deck. Where the two sides meet at the stem it stops on the middle line.
   */
  sweep(writer: ShapeWriter, side: number, outline: readonly (readonly [number, number])[], from = 0, to = Number.POSITIVE_INFINITY): void {
    const faces = outlineNormals(outline);
    const span = stations.filter((aft) => aft >= from && aft <= to);
    const place = (aft: number, [across, over]: readonly [number, number]) => {
      const { point, out } = railLine(aft, side);
      point.addScaledVector(out, across);
      point.y += over;
      if (point.x * side < 0) point.x = 0;
      return point;
    };
    const turned = (aft: number, normal: { x: number; y: number }) => {
      const { out } = railLine(aft, side);
      return out.multiplyScalar(normal.x).setY(normal.y).normalize();
    };
    for (let i = 1; i < span.length; i += 1) {
      const a = span[i - 1] ?? 0;
      const b = span[i] ?? a;
      faces.forEach((face, k) => {
        const p = outline[k];
        const q = outline[(k + 1) % outline.length];
        if (!p || !q) return;
        writer.quad(
          place(a, p), place(b, p), place(b, q), place(a, q),
          turned(a, face.start), turned(b, face.start), turned(b, face.end), turned(a, face.end),
          turned((a + b) / 2, face.edge),
        );
      });
    }
  }
}

/** The cap rail's section: a flat board with rounded edges, its top at the rail's height. */
const capOutline: readonly (readonly [number, number])[] = (() => {
  const half = shipRail.width / 2;
  const low = shipHull.rail - shipRail.thickness;
  const corners = [
    [half - cornerRadius, low + cornerRadius, -90],
    [half - cornerRadius, shipHull.rail - cornerRadius, 0],
    [-half + cornerRadius, shipHull.rail - cornerRadius, 90],
    [-half + cornerRadius, low + cornerRadius, 180],
  ] as const;
  return corners.flatMap(([x, y, from]) =>
    Array.from({ length: cornerSteps + 1 }, (_, k) => {
      const angle = ((from + (90 * k) / cornerSteps) * Math.PI) / 180;
      return [x + cornerRadius * Math.cos(angle), y + cornerRadius * Math.sin(angle)] as const;
    }),
  );
})();

function box(low: readonly [number, number], high: readonly [number, number]): readonly (readonly [number, number])[] {
  return [low, [high[0], low[1]], high, [low[0], high[1]]];
}

/** The deck between the two rail lines, crowned at the middle line. */
function addDeck(hull: HullWriter): void {
  const writer = hull.piece(shipMaterials.deck, 0, (p) => [p.z, p.x]);
  const across = 10;
  const at = (aft: number, k: number) => {
    const breadth = Math.max(hullBreadth(aft), 1e-4);
    const x = breadth * ((2 * k) / across - 1);
    const share = x / breadth;
    return new Vector3(x, hullDeck(aft) + shipHull.camber * (1 - share * share), aft - shipHull.stem);
  };
  const normal = (aft: number, k: number) => {
    const breadth = Math.max(hullBreadth(aft), 0.2);
    const rise = (hullDeck(aft + 0.05) - hullDeck(aft)) / 0.05;
    return new Vector3((2 * shipHull.camber * ((2 * k) / across - 1)) / breadth, 1, -rise).normalize();
  };
  const up = new Vector3(0, 1, 0);
  for (let i = 1; i < stations.length; i += 1) {
    const a = stations[i - 1] ?? 0;
    const b = stations[i] ?? a;
    for (let k = 0; k < across; k += 1) {
      writer.quad(at(a, k), at(a, k + 1), at(b, k + 1), at(b, k), normal(a, k), normal(a, k + 1), normal(b, k + 1), normal(b, k), up);
    }
  }
}

function addStanchions(hull: HullWriter, side: number): void {
  const end = shipHull.stem + shipHull.aft;
  let id = 0;
  for (let aft = stanchion.every / 2; aft < end; aft += stanchion.every) {
    id += 1;
    const { point, out } = railLine(aft, side);
    const along = new Vector3(-out.z, 0, out.x).multiplyScalar(stanchion.along / 2);
    const deep = out.clone().multiplyScalar(stanchion.deep / 2);
    const middle = point.clone().addScaledVector(out, -shipRail.plate / 2 - stanchion.deep / 2);
    const height = shipHull.rail - shipRail.thickness;
    const writer = hull.piece(shipMaterials.paint, (id * 0.37 + side * 0.11 + 1) % 1, (p) => [p.y, p.z]);
    const corner = (u: number, v: number, y: number) => middle.clone().addScaledVector(along, u).addScaledVector(deep, v).setY(middle.y + y);
    const faces = [
      [corner(-1, -1, 0), corner(1, -1, 0), corner(1, -1, height), corner(-1, -1, height), deep.clone().negate()],
      [corner(1, -1, 0), corner(1, 1, 0), corner(1, 1, height), corner(1, -1, height), along.clone()],
      [corner(-1, -1, 0), corner(-1, 1, 0), corner(-1, 1, height), corner(-1, -1, height), along.clone().negate()],
    ] as const;
    for (const [a, b, c, d, normal] of faces) writer.flat(a, b, c, d, normal.normalize());
  }
}

/** The stem's post, a little higher than the rails that meet on it. */
function addStem(hull: HullWriter): void {
  const writer = hull.piece(shipMaterials.paint, 0.5, (p) => [p.y, p.x]);
  const top = hullDeck(0) + shipHull.rail + 0.1;
  const [half, fore, aft, low] = [0.09, -shipHull.stem - 0.16, -shipHull.stem + 0.2, -1];
  const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
  writer.flat(v(-half, top, fore), v(half, top, fore), v(half, top, aft), v(-half, top, aft), v(0, 1, 0));
  writer.flat(v(-half, low, aft), v(half, low, aft), v(half, top, aft), v(-half, top, aft), v(0, 0, 1));
  writer.flat(v(-half, low, fore), v(half, low, fore), v(half, top, fore), v(-half, top, fore), v(0, 0, -1));
  for (const side of [-1, 1]) writer.flat(v(side * half, low, fore), v(side * half, low, aft), v(side * half, top, aft), v(side * half, top, fore), v(side, 0, 0));
}

export function createShip(): BufferGeometry {
  const hull = new HullWriter();
  addDeck(hull);
  addStem(hull);
  for (const side of [-1, 1]) {
    const along = (p: Vector3) => [p.z, p.x] as const;
    const upright = (p: Vector3) => [p.z, p.y] as const;
    const half = shipRail.plate / 2;
    hull.sweep(hull.piece(shipMaterials.teak, 0.3 + 0.2 * side, along), side, capOutline);
    hull.sweep(hull.piece(shipMaterials.paint, 0.4 + 0.1 * side, upright), side, box([-half, -0.02], [half, shipHull.rail - shipRail.thickness]));
    hull.sweep(hull.piece(shipMaterials.paint, 0.6 + 0.1 * side, upright), side, box([-0.1, -shipHull.deck - shipHull.sheer - 1], [half, -0.02]));
    hull.sweep(hull.piece(shipMaterials.teak, 0.7 + 0.1 * side, along), side, box([-half - margin.width, -0.02], [-half, margin.rise]));
    addStanchions(hull, side);
  }
  const { positions, normals, pieces, grains } = hull.attributes;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("aPiece", new Float32BufferAttribute(pieces, 2));
  geometry.setAttribute("aGrain", new Float32BufferAttribute(grains, 2));
  geometry.computeBoundingSphere();
  return geometry;
}
