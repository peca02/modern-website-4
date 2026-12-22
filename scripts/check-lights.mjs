// The three lights of Landfall keep the rhythms the chart gives them: samples what the ship sees of each (lib/light.ts
// seaLights) every millisecond for a minute of the scene clock, Holdfast's lens advanced as the scene advances it at
// full winding (advanceLens), and compares the flashes, their spacing, the period and the dark with each light's
// notation. Also: every light shows at clock 0 (stills), no two flashes start within a second of one another, and no
// two lights share a rhythm.
//
//   node scripts/check-lights.mjs
import "./lib/alias.mjs";

const { advanceLens, seaLights } = await import("../lib/light.ts");
const { storyEnd } = await import("../lib/beats.ts");
const { shipStation } = await import("../lib/lighthouse/ship.ts");

const step = 0.001;
const seconds = 60;
/** A light counts as lit above this level; the loom before a flash stays below it. */
const lit = 0.5;
/** Seconds a time may be off, and the shortest flash a visitor can count (a few frames). */
const tolerance = 0.03;
const shortest = 0.12;

/** What each notation promises: flashes a group and their spacing, or the dark of an occulting light, and the period. */
const promised = {
  "Fl(3) 15s": { period: 15, flashes: 3, spacing: 2.5 },
  "Fl(2) 10s": { period: 10, flashes: 2, spacing: 2.5 },
  "Oc 8s": { period: 8, dark: 2 },
};

let failed = false;
const check = (light, what, good, detail) => {
  if (!good) failed = true;
  console.log(`${good ? "ok  " : "FAIL"} ${light}: ${what} (${detail})`);
};

/** The spans in which a light is lit, whole ones only (those cut by the start or the end are left out). */
function spansOf(levels, above) {
  const spans = [];
  let from = null;
  for (let i = 1; i < levels.length; i += 1) {
    const now = levels[i] > lit === above;
    const before = levels[i - 1] > lit === above;
    if (now && !before) from = i * step;
    if (!now && before && from !== null) {
      spans.push([from, i * step]);
      from = null;
    }
  }
  return spans;
}

const near = (a, b) => Math.abs(a - b) <= tolerance;
const show = (values) => [...new Set(values.map((value) => value.toFixed(2)))].join(", ");

const turn = { angle: 0, time: 0 };
const levels = seaLights.map(() => []);
const samples = Math.round(seconds / step);
for (let i = 0; i <= samples; i += 1) {
  const time = i * step;
  advanceLens(turn, time, storyEnd, 100, 1);
  seaLights.forEach((light, k) => levels[k].push(light.seen(time, turn.angle, shipStation.angle)));
}

const rhythms = seaLights.map((light) => light.rhythm);
check("all three", "different rhythms", new Set(rhythms).size === rhythms.length, rhythms.join(", "));
seaLights.forEach(({ rhythm }, k) => {
  const own = levels[k];
  const promise = promised[rhythm];
  if (!promise) {
    check(rhythm, "a known rhythm", false, "not in this script");
    return;
  }
  check(rhythm, "levels finite and within 0 to 1", own.every((level) => Number.isFinite(level) && level >= 0 && level <= 1), `${own.length} samples`);
  check(rhythm, "lit at clock 0", own[0] > 0.99, own[0].toFixed(2));
  if (promise.dark !== undefined) {
    const darks = spansOf(own, false);
    const lengths = darks.map(([from, to]) => to - from);
    const starts = darks.slice(1).map(([from], i) => from - darks[i][0]);
    check(rhythm, `dark ${promise.dark} s`, lengths.length > 3 && lengths.every((length) => Math.abs(length - promise.dark) < 0.15), `${show(lengths)} s`);
    check(rhythm, `every ${promise.period} s`, starts.every((gap) => near(gap, promise.period)), `${show(starts)} s`);
    check(rhythm, "lit longer than dark", promise.period - Math.max(...lengths) > Math.max(...lengths), `${(promise.period - Math.max(...lengths)).toFixed(2)} s lit`);
    return;
  }
  const flashes = spansOf(own, true);
  const lengths = flashes.map(([from, to]) => to - from);
  const gaps = flashes.slice(1).map(([from], i) => from - flashes[i][0]);
  const long = promise.period - (promise.flashes - 1) * promise.spacing;
  check(rhythm, "each flash long enough to count", Math.min(...lengths) >= shortest, `${show(lengths)} s`);
  check(rhythm, "no two flashes within a second", Math.min(...gaps) > 1, `${Math.min(...gaps).toFixed(2)} s apart at least`);
  check(rhythm, `${promise.spacing} s within a group, ${long} s between groups`, gaps.every((gap) => near(gap, promise.spacing) || near(gap, long)), `${show(gaps)} s`);
  const ends = gaps.flatMap((gap, i) => (near(gap, long) ? [i] : []));
  const groups = ends.slice(1).map((end, i) => end - ends[i]);
  check(rhythm, `${promise.flashes} flashes a group`, groups.length > 1 && groups.every((count) => count === promise.flashes), groups.join(", "));
  const periods = ends.slice(1).map((end, i) => flashes[end + 1][0] - flashes[ends[i] + 1][0]);
  check(rhythm, `every ${promise.period} s`, periods.every((period) => near(period, promise.period)), `${show(periods)} s`);
});
if (failed) {
  console.error("lights: FAIL");
  process.exit(1);
}
console.log("lights: every rhythm as the chart gives it");
