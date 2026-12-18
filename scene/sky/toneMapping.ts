import { ToneMappingMode } from "postprocessing";
import { ACESFilmicToneMapping, type ToneMapping } from "three";

/**
 * The tone mapping operator, ACES filmic (the choice and its reason: docs/ART_DIRECTION.md, Post-processing), and
 * its inverse in JavaScript, mirroring three's tonemapping_pars_fragment chunk. The HDR chain's ToneMappingEffect
 * (scene/Post.tsx) includes the same chunk at the renderer's exposure, so the inverse holds wherever the tone mapping
 * runs. It turns the page colour into the scene radiance that displays as exactly that colour, so the horizon behind
 * the text column equals the page.
 */

type Vec = readonly [number, number, number];
/** Row-major 3×3. */
type Matrix = readonly [Vec, Vec, Vec];

/** GLSL's mat3(a, b, c) takes columns; rows are what JavaScript multiplies with. */
function fromColumns(a: Vec, b: Vec, c: Vec): Matrix {
  return [
    [a[0], b[0], c[0]],
    [a[1], b[1], c[1]],
    [a[2], b[2], c[2]],
  ];
}

function multiply(m: Matrix, v: Vec): Vec {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

function invert(m: Matrix): Matrix {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

const map = (v: Vec, f: (x: number) => number): Vec => [f(v[0]), f(v[1]), f(v[2])];
const saturate = (x: number) => Math.min(Math.max(x, 0), 1);

const acesInput = fromColumns([0.59719, 0.076, 0.0284], [0.35458, 0.90834, 0.13383], [0.04823, 0.01566, 0.83777]);
const acesOutput = fromColumns([1.60475, -0.10208, -0.00327], [-0.53108, 1.10813, -0.07276], [-0.07367, -0.00605, 1.07602]);
const acesInputInverse = invert(acesInput);
const acesOutputInverse = invert(acesOutput);

function rrtAndOdtFit(v: number): number {
  return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
}

/** The positive root of rrtAndOdtFit(v) = y. */
function rrtAndOdtFitInverse(y: number): number {
  const a = 0.983729 * y - 1;
  const b = 0.432951 * y - 0.0245786;
  const c = 0.238081 * y + 0.000090537;
  return (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

/** Scene-linear radiance to display-linear sRGB (before the sRGB transfer), as the shaders do. */
export function toneMap(colour: Vec, exposure: number): Vec {
  const fitted = map(multiply(acesInput, map(colour, (c) => (c * exposure) / 0.6)), rrtAndOdtFit);
  return map(multiply(acesOutput, fitted), saturate);
}

/** Display-linear sRGB to the scene-linear radiance that toneMap turns back into it. */
export function inverseToneMap(display: Vec, exposure: number): Vec {
  const fitted = multiply(acesOutputInverse, display);
  return map(multiply(acesInputInverse, map(fitted, rrtAndOdtFitInverse)), (c) => (c * 0.6) / exposure);
}

/**
 * The renderer's operator and exposure, and the same operator as the chain's effect; scene/Scene.tsx sets them and the
 * horizon's inverse reads the exposure.
 */
export const toneMapping: { readonly operator: ToneMapping; readonly chainMode: ToneMappingMode; readonly exposure: number } = {
  operator: ACESFilmicToneMapping,
  chainMode: ToneMappingMode.ACES_FILMIC,
  exposure: 1,
};
