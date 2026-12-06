import { ACESFilmicToneMapping, AgXToneMapping, type ToneMapping } from "three";

/**
 * The tone mapping operator and its inverse in JavaScript, mirroring three's tonemapping_pars_fragment chunk
 * (postprocessing's ToneMappingEffect includes the same chunk). The inverse turns the page colour into the
 * scene radiance that displays as exactly that colour, so the horizon behind the text column equals the page.
 */

export type Operator = "agx" | "aces";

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

const rec2020ToSrgb = fromColumns([1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]);
const srgbToRec2020 = fromColumns([0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.088], [0.0433, 0.0113, 0.8956]);
const agxInset = fromColumns(
  [0.856627153315983, 0.137318972929847, 0.11189821299995],
  [0.0951212405381588, 0.761241990602591, 0.0767994186031903],
  [0.0482516061458583, 0.101439036467562, 0.811302368396859],
);
const agxOutset = fromColumns(
  [1.1271005818144368, -0.1413297634984383, -0.14132976349843826],
  [-0.11060664309660323, 1.157823702216272, -0.11060664309660294],
  [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405],
);
const rec2020ToSrgbInverse = invert(rec2020ToSrgb);
const srgbToRec2020Inverse = invert(srgbToRec2020);
const agxInsetInverse = invert(agxInset);
const agxOutsetInverse = invert(agxOutset);
const agxMinEv = -12.47393;
const agxMaxEv = 4.026069;

function agxContrast(x: number): number {
  const x2 = x * x;
  const x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

/** agxContrast rises over 0–1, so bisection finds its inverse to double precision. */
function agxContrastInverse(y: number): number {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    if (agxContrast(mid) < y) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Scene-linear radiance to display-linear sRGB (before the sRGB transfer), as the shaders do. */
export function toneMap(colour: Vec, operator: Operator, exposure: number): Vec {
  if (operator === "aces") {
    const fitted = map(multiply(acesInput, map(colour, (c) => (c * exposure) / 0.6)), rrtAndOdtFit);
    return map(multiply(acesOutput, fitted), saturate);
  }
  const encoded = map(multiply(agxInset, multiply(srgbToRec2020, map(colour, (c) => c * exposure))), (c) =>
    saturate((Math.log2(Math.max(c, 1e-10)) - agxMinEv) / (agxMaxEv - agxMinEv)),
  );
  const shaped = multiply(agxOutset, map(encoded, agxContrast));
  return map(multiply(rec2020ToSrgb, map(shaped, (c) => Math.max(c, 0) ** 2.2)), saturate);
}

/** Display-linear sRGB to the scene-linear radiance that toneMap turns back into it. */
export function inverseToneMap(display: Vec, operator: Operator, exposure: number): Vec {
  if (operator === "aces") {
    const fitted = multiply(acesOutputInverse, display);
    return map(multiply(acesInputInverse, map(fitted, rrtAndOdtFitInverse)), (c) => (c * 0.6) / exposure);
  }
  const shaped = map(multiply(rec2020ToSrgbInverse, display), (c) => Math.max(c, 0) ** (1 / 2.2));
  const encoded = map(multiply(agxOutsetInverse, shaped), agxContrastInverse);
  const logs = map(encoded, (c) => 2 ** (c * (agxMaxEv - agxMinEv) + agxMinEv));
  return map(multiply(srgbToRec2020Inverse, multiply(agxInsetInverse, logs)), (c) => c / exposure);
}

/** The renderer's operator for an Operator name. */
export const threeOperator: Readonly<Record<Operator, ToneMapping>> = {
  agx: AgXToneMapping,
  aces: ACESFilmicToneMapping,
};

/** The operator and exposure the renderer uses; phase 1, step 7 compares the two and keeps one. */
export const toneMapping: { readonly operator: Operator; readonly exposure: number } = { operator: "agx", exposure: 1 };
