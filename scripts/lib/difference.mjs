/**
 * The largest difference between the components of two samples; Infinity where one is not a finite number, since every
 * comparison with NaN is false and a check that keeps the largest difference would pass over it.
 */
export function difference(expected, actual) {
  const delta = Math.max(...expected.map((value, i) => Math.abs(value - actual[i])));
  return Number.isFinite(delta) ? delta : Infinity;
}
