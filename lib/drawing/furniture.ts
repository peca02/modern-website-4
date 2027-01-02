import { items, type Material } from "@/lib/lighthouse/rooms";
import { trace, type Point } from "@/lib/drawing/trace";
import { seen, type Seen } from "@/lib/drawing/view";

/** The rooms' furniture behind the cut. */

type Piece = Seen & { readonly material: Material; readonly low: Point; readonly high: Point };

const pieces: readonly Piece[] = items
  .flatMap((item) => {
    const solids = item.solids.map((solid) => ({ material: solid.material, ...seen(solid) }));
    return solids.every((solid) => solid.depth <= 0) ? solids : [];
  })
  .map((solid) => {
    const places = solid.outline.map(([u]) => u);
    const heights = solid.outline.map(([, y]) => y);
    return { ...solid, low: [Math.min(...places), Math.min(...heights)] as const, high: [Math.max(...places), Math.max(...heights)] as const };
  })
  .sort((a, b) => a.depth - b.depth);

/** Two pieces that only touch do not hide each other. */
const overlap = 0.01;
const hides = (a: Piece, b: Piece) =>
  a.low[0] < b.high[0] - overlap && b.low[0] < a.high[0] - overlap && a.low[1] < b.high[1] - overlap && b.low[1] < a.high[1] - overlap;

/**
 * The furniture as few paths, drawn one over another: in one path every line shows through every fill, so a piece that
 * stands before another goes into a later one. Each goes into the first it can.
 */
type Sheet = { readonly material: Material; readonly pieces: Piece[] };

const sheets = pieces.reduce<Sheet[]>((list, piece) => {
  const under = list.findLastIndex((sheet) => sheet.pieces.some((other) => hides(other, piece)));
  const sheet = list.slice(under + 1).find((candidate) => candidate.material === piece.material);
  if (sheet) sheet.pieces.push(piece);
  else list.push({ material: piece.material, pieces: [piece] });
  return list;
}, []);

export const furniture = sheets.map(({ material, pieces: drawn }) => ({
  material,
  path: trace((path) => {
    for (const { outline, edge } of drawn) {
      path.closed(outline);
      if (edge.length > 0) path.open(edge);
    }
  }),
}));
