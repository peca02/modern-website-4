// Renders the site's sound (lib/sound) in headless Chromium and measures it: every continuous layer alone, the whole
// ambience at every chapter, every event alone, bursts of stones and ticks, and the loud moments together, in stereo
// OfflineAudioContexts at 48 kHz, driven as the page drives the engine.
//
//   node scripts/check-sound.mjs [--only <part of a name>] [--look <file.png>] [--wav <folder>] [--root <copy>]
//     [--seconds <length of the ambience's cases>]
//
// One line a case: the level (RMS, dBFS) and the K-weighted level (LUFS, ITU-R BS.1770 without gating; for an event the
// loudest 400 ms), the highest sample, the seconds until an event has died away (under -60 dBFS), the spectral centroid and
// the share of the energy between 200 and 4000 Hz, which is what a laptop or a phone plays. It fails on a value that is not
// finite, on an error, on silence and on sound where there should be none, on a sample at or above 0.99, on a DC offset, on
// a click where the engine turns on or off or a level steps, on two renders of a case that differ, on a level outside its
// range, on too little for a small speaker, on a slow start and on too many nodes. --look draws every case as a waveform
// over a spectrogram (30 Hz to 16 kHz, logarithmic) on contact sheets, where --seconds 180 shows a loop that repeats;
// --wav writes every case to listen to; --root checks a copy of the repository.
import "./lib/alias.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { serveModules } from "./lib/browserModules.mjs";

const { at, holdfastAt, roomsAt, seaState, thresholds, tide } = await import("../lib/beats.ts");
const { tideHeight } = await import("../lib/lighthouse/tide.ts");
const { shipCourse } = await import("../lib/lighthouse/ship.ts");
const { createPose, createStorm, lampCatch, lampDying, lampFlame, poseAt, stormAt } = await import("../scene/direction.ts");

const { values: options } = parseArgs({ options: { only: { type: "string" }, look: { type: "string" }, wav: { type: "string" }, root: { type: "string" }, seconds: { type: "string" } } });

const rate = 48000;
const ship = { ahead: 0, heading: shipCourse.heading, heave: 0, pitch: 0, roll: 0 };

/** The state the page gives the engine at a story position, from the site's own functions. */
function stateAt(position, way = 0) {
  const pose = poseAt(position, 1.6, createPose(), position >= thresholds.crankAutoWound ? 100 : 0, ship);
  const { sky, sea, rain } = stormAt(position, createStorm());
  const height = pose.eye.y - tideHeight(tide(position));
  return { position, tide: tide(position), sea: seaState(position), height, distance: Math.hypot(pose.eye.x, pose.eye.z), way, storm: { sky, sea, rain } };
}

const lowWater = at("low-water", 0.6);
const storm = holdfastAt(0.42);
const calm = holdfastAt(0.76);
const inTower = at("climb", 0.5);
const aboard = at("landfall", 0.62);
const firstLight = at("first-light", 0.7);

/** Ranges of the K-weighted level: the mix over the story, then each part of it. */
const quiet = [-34.5, -29.5];
const day = [-30.5, -26.5];

const cases = [];
/** Sound that goes on: measured from the third second, over at least three waves. */
const bed = (name, position, range, more = {}) => cases.push({ name, seconds: 24, from: 2, frames: [[0, stateAt(position, more.way)]], range, ...more, ...(options.seconds && { seconds: Number(options.seconds) }) });
const event = (name, position, events, range, more = {}) =>
  cases.push({ name, seconds: 5, from: 0, event: true, frames: [[0, stateAt(position)]], events: events.map(([time, entry]) => [1.5 + time, entry]), range, ...more });
/** Not a level but its absence. */
const none = [-Infinity, -Infinity];

bed("sea, low water", lowWater, [-36, -29], { solo: ["sea"] });
bed("sea, flood", at("foundation", 0.75), [-33, -27], { solo: ["sea"] });
bed("sea, from the shaft", at("shaft", 0.9), [-38, -30], { solo: ["sea"] });
bed("sea, through the wall", inTower, [-52, -40], { solo: ["sea"], small: 0.12 });
bed("sea, aboard", aboard, [-35, -29], { solo: ["sea"] });
bed("sea, aboard under way", aboard, [-29, -22], { solo: ["sea"], way: 1 });
bed("sea, storm", storm, [-26, -20], { solo: ["sea"] });
bed("sea, calm", calm, [-38, -30], { solo: ["sea"] });
bed("wind, low water", lowWater, [-52, -40], { solo: ["wind"] });
bed("wind, courses", at("courses", 0.5), [-38, -31], { solo: ["wind"] });
bed("wind, shaft", at("shaft", 0.85), [-33, -27], { solo: ["wind"] });
bed("wind, rooms", roomsAt(0.4), [-39, -31], { solo: ["wind"] });
bed("wind, gallery", at("lantern", 0.6), [-34, -27], { solo: ["wind"] });
bed("wind, in the tower", inTower, [-70, -48], { solo: ["wind"], small: 0.1 });
bed("wind, in the lantern", at("climb", 0.95), [-56, -42], { solo: ["wind"], small: 0.2 });
bed("wind, night", at("night", 0.5), [-38, -31], { solo: ["wind"] });
bed("wind, first light", firstLight, [-55, -42], { solo: ["wind"] });
bed("wind, aboard", aboard, [-37, -30], { solo: ["wind"] });
bed("wind, storm", storm, [-26, -19], { solo: ["wind"] });
bed("wind, calm", calm, [-54, -42], { solo: ["wind"] });
bed("room tone", inTower, [-44, -37], { solo: ["room"], small: 0.12 });
bed("room tone, outside", at("lantern", 0.6), none, { solo: ["room"], seconds: 6 });
bed("rain, storm", storm, [-33, -26], { solo: ["rain"] });
bed("rain, a dry day", at("shaft", 0.5), none, { solo: ["rain"], seconds: 6 });

bed("Low water", lowWater, quiet);
bed("Foundation", at("foundation", 0.45), day);
bed("Courses", at("courses", 0.4), day);
bed("The shaft", at("shaft", 0.7), day);
bed("Rooms", roomsAt(0.4), day);
bed("Lantern and lens", at("lantern", 0.6), day);
bed("The climb, on the stair", inTower, [-40, -35], { small: 0.12 });
bed("Night", at("night", 0.6), quiet);
bed("First light", firstLight, [-36, -31]);
bed("Landfall, at the rail", aboard, quiet);
bed("Holdfast, the storm", storm, [-20, -16]);
bed("Holdfast, the calm", calm, quiet);

const stone = (weight, closing = false) => ({ kind: "stone", weight, closing });
const tick = (winding, back = false) => ({ kind: "tick", winding, back });
const wave = (strength, id, age = 0) => ({ kind: "break", strength, age, id });
const flame = (lit) => ({ kind: "flame", lit, seconds: lit ? lampFlame.catchSeconds : lampFlame.dieSeconds, levels: Array.from({ length: 301 }, (_, i) => (lit ? lampCatch : lampDying)(i / 100)) });
const solo = (...ids) => ({ solo: ids });
event("stone, 0.7 t", at("courses", 0.3), [[0, stone(0.7)]], [-37, -23], solo("stone"));
event("stone, 2.75 t", at("courses", 0.3), [[0, stone(2.75)]], [-34, -21], solo("stone"));
event("stone, 9 t", at("foundation", 0.4), [[0, stone(9)]], [-31, -19], { ...solo("stone"), small: 0.2 });
event("the closing stone", at("courses", 0.8), [[0, stone(3.6, true)]], [-23, -14], { ...solo("stone"), seconds: 8 });
event("six stones one by one", at("foundation", 0.4), Array.from({ length: 6 }, (_, i) => [i * 0.55, stone(2 + i)]), [-32, -19], solo("stone"));
event("part, timber", roomsAt(0.4), [0, 0.5, 1, 1.5].map((time) => [time, { kind: "part", material: "timber" }]), [-38, -26], solo("part"));
event("part, iron", at("shaft", 0.5), [0, 0.5, 1, 1.5].map((time) => [time, { kind: "part", material: "iron" }]), [-38, -26], solo("part"));
event("ticks, one by one", firstLight, [0, 0.4, 0.8, 1.2, 1.6, 2].map((time, i) => [time, tick(i * 20)]), [-42, -26], { ...solo("tick"), small: 0.25 });
event("ticks, let back", firstLight, [0, 0.4, 0.8, 1.2].map((time, i) => [time, tick(60 - i * 10, true)]), [-50, -32], solo("tick"));
event("flame, catching", firstLight, [[0, flame(true)]], [-34, -28], { ...solo("flame"), seconds: 8 });
event("flame, dying", firstLight, [[0, flame(false)]], [-40, -30], { ...solo("flame"), seconds: 4 });
event("foghorn", firstLight, [[0, { kind: "foghorn" }]], [-15.5, -12.5], { ...solo("foghorn"), seconds: 11 });
event("ship's horn", aboard, [[0, { kind: "shipHorn" }]], [-19, -14], { ...solo("shipHorn"), seconds: 8 });
event("break, a wash", storm, [[0, wave(0.12, 3)]], [-34, -22], { ...solo("break"), seconds: 9 });
event("break, half", storm, [[0, wave(0.5, 8)]], [-24, -16], { ...solo("break"), seconds: 9 });
event("break, whole", storm, [[0, wave(1, 21)]], [-16.5, -12.5], { ...solo("break"), seconds: 11 });
event("break, joined late", storm, [[0, wave(1, 21, 1.6)]], [-34, -16], { ...solo("break"), seconds: 9 });

/** As the page would: a call on every frame. */
const everyFrame = (seconds, entry) => Array.from({ length: Math.round(seconds * 60) }, (_, i) => [i / 60, entry(i)]).flatMap(([time, entries]) => entries.map((one) => [time, one]));
event("stones, 240 a second", at("shaft", 0.4), everyFrame(4, (i) => Array.from({ length: 4 }, (_, k) => stone(0.8 + ((i * 7 + k * 3) % 30) / 8))), [-36, -26], { ...solo("stone"), seconds: 7 });
event("stones, 12 a second", at("shaft", 0.4), everyFrame(4, (i) => (i % 5 === 0 ? [stone(1 + ((i * 7) % 30) / 8)] : [])), [-30, -19], { ...solo("stone"), seconds: 7 });
event("ticks, a fast wind", firstLight, everyFrame(2.6, (i) => (i % 3 < 2 ? [tick((i / 156) * 100)] : [])), [-32, -21], { ...solo("tick"), seconds: 5 });

event("the storm with a whole break", storm, [[6, wave(1, 21)]], [-16, -11], { seconds: 18, over: "storm" });
event("the storm, two breaks together", storm, [
  [6, wave(1, 21)],
  [6.5, wave(1, 34)],
], [-15.5, -10], { seconds: 18 });
event("the climax", firstLight, [...Array.from({ length: 14 }, (_, i) => [2 + i * 0.09, tick(86 + i)]), [3.3, { kind: "foghorn" }]], [-15.5, -12], { seconds: 15 });
event("the ship's answer", aboard, [[4, { kind: "shipHorn" }]], [-19, -14], { seconds: 13 });

cases.push({ name: "never turned on", seconds: 4, from: 0, frames: [[0, stateAt(storm)]], events: [[1, stone(3)], [2, { kind: "foghorn" }]], on: false, range: none });
/** Turned off with a horn still sounding, then on again: what is left must be silent in between, and nothing may click. */
const offAndOn = { seconds: 9, from: 0, turns: [[3, false], [6, true]], steps: [0, 3, 6], hushed: [3.55, 5.98] };
cases.push({ name: "off and on, the horn sounding", frames: [[0, stateAt(storm)]], events: [[2.5, { kind: "foghorn" }]], range: [-26, -15], ...offAndOn });
cases.push({ name: "off and on, on the stair", frames: [[0, stateAt(inTower)]], range: [-44, -35], small: 0.12, ...offAndOn });
cases.push({ name: "a jump, storm to stair", seconds: 9, from: 0, frames: [[0, stateAt(storm)], [4, stateAt(inTower)]], events: [[3.2, wave(1, 21)]], hushes: [4], steps: [4], range: [-28, -14] });
cases.push({ name: "a jump, stair to first light", seconds: 9, from: 0, frames: [[0, stateAt(inTower)], [4, stateAt(firstLight)]], steps: [4], range: [-42, -32], small: 0.12 });
const walk = (from, to, seconds) => Array.from({ length: Math.round(seconds * 60) + 1 }, (_, i) => [i / 60, stateAt(from + ((to - from) * i) / (seconds * 60))]);
cases.push({ name: "in at the door, 6 s", seconds: 9, from: 0, frames: walk(at("climb", 0.09), at("climb", 0.25), 6), range: [-38, -28] });
cases.push({ name: "through the whole story, 40 s", seconds: 41, from: 0, frames: walk(0, 10.95, 40), range: [-32, -20], everything: true });
/** Rendered twice, the two compared sample by sample. */
const twice = ["the storm, two breaks together", "stones, 240 a second", "the climax", "Low water"];

/** The most the continuous layers may run at once, and the milliseconds the engine may take of the main thread. */
const most = { sources: 14, filters: 35, milliseconds: 60 };
const ceiling = 0.99;
const silence = -62;
const offset = 0.002;
/** Two renders of a case may differ by a rounding (2.4e-7 measured): Chromium adds up what runs into a node in no fixed order. */
const repeatable = 1e-6;
/** Decibels at least between the wind outside and the wind on the stair. */
const windShut = 12;
/** The share of the energy a small speaker gets, at least. */
const small = 0.3;

/** Everything below runs in the page. */
function installCheck() {
  const db = (value) => 10 * Math.log10(Math.max(value, 1e-30));

  function biquad(input, [b0, b1, b2, a1, a2]) {
    const output = new Float32Array(input.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < input.length; i += 1) {
      const x = input[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      output[i] = y;
    }
    return output;
  }
  /** The K-weighting's two filters at 48 kHz, as ITU-R BS.1770 gives them. */
  const shelf = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585];
  const highPass = [1, -2, 1, -1.99004745483398, 0.99007225036621];
  const weighted = (channel) => biquad(biquad(channel, shelf), highPass);

  const size = 4096;
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const twiddle = Float64Array.from({ length: size }, (_, i) => (i % 2 === 0 ? Math.cos((-Math.PI * i) / size) : Math.sin((-Math.PI * (i - 1)) / size)));
  const order = Uint16Array.from({ length: size }, (_, i) => {
    let reversed = 0;
    for (let bit = 1, rest = i; bit < size; bit <<= 1, rest >>= 1) reversed = (reversed << 1) | (rest & 1);
    return reversed;
  });
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  /** Adds the power spectrum of a stretch to `out`. */
  function addPower(channel, start, out) {
    for (let i = 0; i < size; i += 1) {
      re[order[i]] = (channel[start + i] ?? 0) * window[i];
      im[order[i]] = 0;
    }
    for (let half = 1; half < size; half *= 2) {
      const stride = size / half;
      for (let from = 0; from < size; from += 2 * half) {
        for (let k = 0; k < half; k += 1) {
          const c = twiddle[(k * stride) & ~1];
          const s = twiddle[((k * stride) & ~1) + 1];
          const a = from + k;
          const b = a + half;
          const tr = re[b] * c - im[b] * s;
          const ti = re[b] * s + im[b] * c;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
    for (let i = 0; i < size / 2; i += 1) out[i] += (re[i] * re[i] + im[i] * im[i]) / (size * size * 0.375);
  }

  /** The largest change of slope between neighbouring samples in a stretch: a click has more of it than what it interrupts. */
  function edge(channels, from, to) {
    let most = 0;
    for (const data of channels) {
      for (let i = Math.max(from, 2); i < Math.min(to, data.length); i += 1) most = Math.max(most, Math.abs(data[i] - 2 * data[i - 1] + data[i - 2]));
    }
    return most;
  }

  const kept = [];

  async function render(url, rate, soundCase) {
    const { createSoundEngine, soundIds } = await import(url);
    const context = new OfflineAudioContext(2, Math.round(soundCase.seconds * rate), rate);
    let sources = 0;
    let filters = 0;
    const createSource = context.createBufferSource.bind(context);
    const createFilter = context.createBiquadFilter.bind(context);
    context.createBufferSource = () => ((sources += 1), createSource());
    context.createBiquadFilter = () => ((filters += 1), createFilter());
    const begun = performance.now();
    const engine = createSoundEngine(context);
    const created = performance.now() - begun;
    if (soundCase.solo) for (const id of soundIds) if (!soundCase.solo.includes(id)) engine.fade(id, 0);
    let slowest = 0;
    const follow = (state) => {
      const start = performance.now();
      engine.follow(state);
      slowest = Math.max(slowest, performance.now() - start);
    };
    const played = ({ levels, ...entry }) =>
      levels ? { ...entry, level: (seconds) => levels[Math.min(Math.round(seconds * 100), levels.length - 1)] } : entry;
    const block = 128;
    const steps = new Map();
    const plan = (time, act) => {
      const quantum = Math.round((time * rate) / block);
      steps.set(quantum, [...(steps.get(quantum) ?? []), act]);
    };
    if (soundCase.on !== false) plan(0, () => engine.turn(true));
    for (const [time, state] of soundCase.frames) plan(time, () => follow(state));
    for (const time of soundCase.hushes ?? []) plan(time, () => engine.hush());
    for (const [time, on] of soundCase.turns ?? []) {
      if (on) plan(time, () => follow(soundCase.frames.at(-1)[1]));
      plan(time, () => engine.turn(on));
    }
    for (const [time, entry] of soundCase.events ?? []) plan(time, () => engine.play(played(entry)));
    // What the engine throws is kept: a context that is not resumed would wait for ever.
    let threw = null;
    const run = (acts) => {
      try {
        for (const act of acts) act();
      } catch (error) {
        threw ??= String(error);
      }
    };
    run(steps.get(0) ?? []);
    steps.delete(0);
    for (const [quantum, acts] of steps) {
      context.suspend((quantum * block) / rate).then(() => {
        run(acts);
        context.resume();
      });
    }
    const buffer = await context.startRendering();
    return { channels: [buffer.getChannelData(0), buffer.getChannelData(1)], created, slowest, sources, filters, threw };
  }

  function measure({ channels, created, slowest, sources, filters, threw }, rate, soundCase) {
    const [left, right] = channels;
    const from = Math.round((soundCase.from ?? 0) * rate);
    const count = left.length - from;
    let finite = true;
    let peak = 0;
    let later = 0;
    let power = 0;
    const sums = [0, 0];
    channels.forEach((data, channel) => {
      for (let i = 0; i < data.length; i += 1) {
        const value = data[i];
        if (!Number.isFinite(value)) finite = false;
        peak = Math.max(peak, Math.abs(value));
        if (i >= from) {
          power += value * value;
          later = Math.max(later, Math.abs(value));
          sums[channel] += value;
        }
      }
    });
    const result = { name: soundCase.name, finite, peak, later, rms: db(power / count / 2), dc: Math.max(...sums.map((sum) => Math.abs(sum / count))), created, slowest, sources, filters, threw };
    if (!finite) return { ...result, level: NaN, loudest: NaN, centroid: NaN, small: NaN, dies: NaN };
    const heard = channels.map(weighted);
    let all = 0;
    const slot = Math.round(0.1 * rate);
    const slots = new Float64Array(Math.ceil(left.length / slot));
    for (const data of heard) {
      for (let i = 0; i < data.length; i += 1) {
        const square = data[i] * data[i];
        if (i >= from) all += square;
        slots[Math.floor(i / slot)] += square / slot;
      }
    }
    const loudness = (value) => -0.691 + db(value);
    // Every 400 ms from the first measured slot of 100 on.
    const first = Math.round((soundCase.from ?? 0) * 10);
    const moments = Array.from({ length: slots.length - first - 3 }, (_, i) => slots.subarray(first + i, first + i + 4).reduce((sum, value) => sum + value / 4, 0));
    result.loudest = loudness(Math.max(...moments));
    result.softest = loudness(Math.min(...moments));
    result.level = soundCase.event ? result.loudest : loudness(all / count);

    const spectrum = new Float64Array(size / 2);
    for (const data of channels) for (let i = from; i + size <= data.length; i += size / 2) addPower(data, i, spectrum);
    let energy = 0;
    let turning = 0;
    let middle = 0;
    for (let i = 1; i < spectrum.length; i += 1) {
      const frequency = (i * rate) / size;
      energy += spectrum[i];
      turning += spectrum[i] * frequency;
      if (frequency >= 200 && frequency <= 4000) middle += spectrum[i];
    }
    result.centroid = energy > 0 ? turning / energy : 0;
    result.small = energy > 0 ? middle / energy : 0;
    if (soundCase.event) {
      const last = Math.max(...soundCase.events.map(([time]) => time));
      const slice = Math.round(0.02 * rate);
      let dies = last;
      for (let i = left.length - slice; i > last * rate; i -= slice) {
        let square = 0;
        for (let k = i; k < i + slice; k += 1) square += left[k] * left[k] + right[k] * right[k];
        if (db(square / slice / 2) > -60) {
          dies = (i + slice) / rate;
          break;
        }
      }
      result.dies = dies - last;
    }
    if (soundCase.steps) {
      // The second round a step against the seconds before and after it, once the levels stand again.
      result.edges = soundCase.steps.map((time) => {
        const [before, near, after] = [[-1, -0.03], [-0.03, 1.2], [1.2, 2.2]].map(([a, b]) => edge(channels, Math.round((time + a) * rate), Math.round((time + b) * rate)));
        return near / Math.max(before, after);
      });
    }
    if (soundCase.hushed) {
      const [a, b] = soundCase.hushed.map((time) => Math.round(time * rate));
      result.leak = Math.max(...channels.map((data) => data.subarray(a, b).reduce((most, value) => Math.max(most, Math.abs(value)), 0)));
    }
    return result;
  }

  globalThis.soundCheck = {
    async run(url, rate, soundCase, again, keep) {
      const rendered = await render(url, rate, soundCase);
      const result = measure(rendered, rate, soundCase);
      if (again) {
        const { channels } = await render(url, rate, soundCase);
        result.differs = Math.max(...channels.map((data, channel) => data.reduce((most, value, i) => Math.max(most, Math.abs(value - rendered.channels[channel][i])), 0)));
      }
      if (keep) kept.push({ soundCase, result, channels: rendered.channels });
      return result;
    },
    /** The kept cases in the order they are listed, not in the one they were done in. */
    order(names) {
      kept.sort((a, b) => names.indexOf(a.soundCase.name) - names.indexOf(b.soundCase.name));
    },
    /** The samples of a kept case as 16-bit stereo, in base64. */
    wav(name) {
      const { channels } = kept.find(({ soundCase }) => soundCase.name === name);
      const [left, right] = channels;
      const bytes = new Int16Array(left.length * 2);
      for (let i = 0; i < left.length; i += 1) {
        bytes[2 * i] = Math.round(Math.max(-1, Math.min(1, left[i])) * 32767);
        bytes[2 * i + 1] = Math.round(Math.max(-1, Math.min(1, right[i])) * 32767);
      }
      const raw = new Uint8Array(bytes.buffer);
      let text = "";
      for (let i = 0; i < raw.length; i += 32768) text += String.fromCharCode(...raw.subarray(i, i + 32768));
      return btoa(text);
    },
    /** Draws some of the kept cases into the page: name and numbers, waveform, spectrogram. */
    draw(from, to, columns, rate) {
      document.body.innerHTML = "";
      document.body.style.cssText = `margin:0;padding:8px;background:#111;color:#ddd;font:12px monospace;display:grid;grid-template-columns:repeat(${columns},620px);gap:10px`;
      for (const { soundCase, result, channels } of kept.slice(from, to)) {
        const [width, waveHeight, height] = [620, 60, 260];
        const figure = document.createElement("div");
        figure.innerHTML = `<div>${soundCase.name}: ${result.level.toFixed(1)} LUFS, peak ${result.peak.toFixed(2)}, ${soundCase.seconds} s</div>`;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = waveHeight + height;
        figure.append(canvas);
        document.body.append(figure);
        const paint = canvas.getContext("2d");
        paint.fillStyle = "#000";
        paint.fillRect(0, 0, width, waveHeight + height);
        const samples = channels[0].length;
        const across = Math.max(result.peak, 1e-4);
        channels.forEach((data, channel) => {
          paint.fillStyle = channel === 0 ? "#7fd1ff" : "#ffb27f";
          for (let x = 0; x < width; x += 1) {
            let top = 0;
            for (let i = Math.floor((x / width) * samples); i < ((x + 1) / width) * samples; i += 1) top = Math.max(top, Math.abs(data[i]));
            const h = (top / across) * (waveHeight / 2 - 1);
            paint.fillRect(x, waveHeight / 2 - (channel === 0 ? h : 0), 1, h);
          }
        });
        const image = paint.createImageData(width, height);
        const [low, high] = [30, 16000];
        const columnsPower = [];
        let loudest = 1e-12;
        for (let x = 0; x < width; x += 1) {
          const power = new Float64Array(size / 2);
          addPower(channels[0], Math.floor((x / width) * samples) - size / 2, power);
          addPower(channels[1], Math.floor((x / width) * samples) - size / 2, power);
          columnsPower.push(power);
          for (const value of power) loudest = Math.max(loudest, value);
        }
        const top = 10 * Math.log10(loudest);
        columnsPower.forEach((power, x) => {
          for (let y = 0; y < height; y += 1) {
            const edges = [y, y + 1].map((row) => (low * (high / low) ** (1 - row / height) * size) / rate);
            const [b, a] = [Math.max(Math.ceil(edges[0]), Math.floor(edges[1]) + 1), Math.floor(edges[1])];
            let sum = 0;
            for (let i = a; i < b; i += 1) sum = Math.max(sum, power[i]);
            const share = Math.max(0, Math.min(1, (10 * Math.log10(Math.max(sum, 1e-14)) - top + 75) / 75));
            const i = (y * width + x) * 4;
            image.data[i] = 255 * Math.min(1, Math.max(0, share * 2.4 - 0.8));
            image.data[i + 1] = 255 * Math.min(1, Math.max(0, share * 2 - 0.9)) * 0.95;
            image.data[i + 2] = 255 * Math.min(1, share < 0.45 ? share * 1.7 : Math.max(0.12, 1.5 - share * 1.7));
            image.data[i + 3] = 255;
          }
        });
        paint.putImageData(image, 0, waveHeight);
        paint.font = "10px monospace";
        for (const frequency of [100, 200, 500, 1000, 2000, 4000, 10000]) {
          const y = waveHeight + height * (1 - Math.log(frequency / low) / Math.log(high / low));
          paint.fillStyle = "rgba(255,255,255,0.18)";
          paint.fillRect(0, y, width, 1);
          paint.fillStyle = "#fff";
          paint.fillText(frequency >= 1000 ? `${frequency / 1000}k` : String(frequency), 2, y - 2);
        }
        for (let second = 1; second < soundCase.seconds; second += 1) {
          paint.fillStyle = second % 5 === 0 ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.22)";
          paint.fillRect((second / soundCase.seconds) * width, waveHeight - 5, 1, 5);
        }
      }
    },
  };
}

const chosen = cases.filter(({ name }) => !options.only || options.only.split("|").some((part) => name.toLowerCase().includes(part.toLowerCase())));
if (chosen.length === 0) throw new Error(`no case is named like ${options.only}`);

const started = performance.now();
const browser = await chromium.launch();
const results = new Map();
try {
  const page = await browser.newPage({ viewport: { width: 1900, height: 1200 } });
  page.on("pageerror", (error) => console.error(`page: ${error.message}`));
  const load = await serveModules(page, ...(options.root ? [options.root] : []));
  const engine = load("lib/sound/engine.ts");
  await page.evaluate(`(${installCheck})()`);
  const keep = Boolean(options.look || options.wav);
  const queue = [...chosen];
  const hands = Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      results.set(next.name, await page.evaluate(([url, rate, one, again, keep]) => globalThis.soundCheck.run(url, rate, one, again, keep), [engine, rate, next, twice.includes(next.name), keep]));
    }
  });
  await Promise.all(hands);
  await page.evaluate((names) => globalThis.soundCheck.order(names), chosen.map(({ name }) => name));
  if (options.wav) {
    mkdirSync(options.wav, { recursive: true });
    for (const { name } of chosen) {
      const data = Buffer.from(await page.evaluate((one) => globalThis.soundCheck.wav(one), name), "base64");
      const head = Buffer.alloc(44);
      head.write("RIFF", 0);
      head.writeUInt32LE(36 + data.length, 4);
      head.write("WAVEfmt ", 8);
      head.writeUInt32LE(16, 16);
      head.writeUInt16LE(1, 20);
      head.writeUInt16LE(2, 22);
      head.writeUInt32LE(rate, 24);
      head.writeUInt32LE(rate * 4, 28);
      head.writeUInt16LE(4, 32);
      head.writeUInt16LE(16, 34);
      head.write("data", 36);
      head.writeUInt32LE(data.length, 40);
      writeFileSync(`${options.wav}/${name.replace(/[^a-z0-9.]+/gi, "-")}.wav`, Buffer.concat([head, data]));
    }
  }
  if (options.look) {
    const perSheet = 9;
    for (let sheet = 0; sheet * perSheet < chosen.length; sheet += 1) {
      await page.evaluate(([from, to, rate]) => globalThis.soundCheck.draw(from, to, 3, rate), [sheet * perSheet, (sheet + 1) * perSheet, rate]);
      const file = chosen.length > perSheet ? options.look.replace(/(\.png)?$/i, `-${sheet + 1}.png`) : options.look;
      await page.screenshot({ path: file, fullPage: true });
      console.log(`sound: ${file}`);
    }
  }
} finally {
  await browser.close();
}

const failures = [];
const fail = (name, what) => failures.push(`${name}: ${what}`);
const column = (text, width) => String(text).padStart(width);
console.log(`${"case".padEnd(34)}${column("RMS", 7)}${column("LUFS", 7)}${column("loudest", 9)}${column("softest", 9)}${column("peak", 7)}${column("dies", 7)}${column("centre", 8)}${column("200-4k", 8)}`);
for (const one of chosen) {
  const result = results.get(one.name);
  const number = (value, digits = 1) => (value === undefined ? "" : Number.isFinite(value) ? (value < -199 ? "-inf" : value.toFixed(digits)) : String(value));
  console.log(
    `${one.name.padEnd(34)}${column(number(result.rms), 7)}${column(number(result.level), 7)}${column(number(result.loudest), 9)}${column(number(result.softest), 9)}${column(number(result.peak, 3), 7)}${column(result.dies === undefined ? "" : `${number(result.dies)} s`, 7)}${column(`${number(result.centroid, 0)}`, 8)}${column(`${number(result.small * 100, 0)} %`, 8)}`,
  );
  if (result.threw) fail(one.name, `the engine threw: ${result.threw}`);
  if (!result.finite) {
    fail(one.name, "a value that is not finite");
    continue;
  }
  if (result.peak >= ceiling) fail(one.name, `a sample of ${result.peak.toFixed(3)}, ${ceiling} at most`);
  if (result.dc > offset) fail(one.name, `a DC offset of ${result.dc.toFixed(4)}`);
  const [lowest, highest] = one.range;
  if (lowest === -Infinity) {
    if (result.later > 1e-6) fail(one.name, `sound where there should be none (peak ${result.later.toExponential(1)})`);
    continue;
  }
  if (!one.event && result.rms < silence) fail(one.name, `silence (${result.rms.toFixed(1)} dBFS)`);
  if (one.event && result.loudest < silence) fail(one.name, `silence (${result.loudest.toFixed(1)} LUFS at its loudest)`);
  if (!(result.level >= lowest && result.level <= highest)) fail(one.name, `${result.level.toFixed(1)} LUFS, not within ${lowest} to ${highest}`);
  if (result.small < (one.small ?? small)) fail(one.name, `only ${(result.small * 100).toFixed(0)} % of the energy within 200 to 4000 Hz`);
  if (result.edges?.some((edge) => edge > 1.6)) fail(one.name, `a click where a level steps (${result.edges.map((edge) => edge.toFixed(1)).join(", ")} times the sound's own edges)`);
  if (result.leak > 0) fail(one.name, `sound while off (peak ${result.leak.toExponential(1)})`);
  if (result.differs > repeatable) fail(one.name, `two renders of it differ by ${result.differs.toExponential(1)}`);
  if (one.everything && (result.sources > most.sources || result.filters > most.filters)) fail(one.name, `${result.sources} sources and ${result.filters} filters, ${most.sources} and ${most.filters} at most`);
}

const [outside, inside] = ["wind, gallery", "wind, in the tower"].map((name) => results.get(name)?.level);
if (outside !== undefined && inside !== undefined) {
  console.log(`sound: the wind on the stair is ${(outside - inside).toFixed(1)} dB under the one on the gallery`);
  if (!(outside - inside >= windShut)) fail("wind, in the tower", `only ${(outside - inside).toFixed(1)} dB under the wind outside`);
}
const everything = results.get(chosen.find((one) => one.everything)?.name);
if (everything) console.log(`sound: ${everything.sources} looping sources and ${everything.filters} filters for all continuous layers`);
const made = [...results.values()].map(({ created }) => created).sort((a, b) => a - b);
const median = made[Math.floor(made.length / 2)];
const slowest = Math.max(...[...results.values()].map(({ slowest }) => slowest));
if (median > most.milliseconds) fail("the engine", `${median.toFixed(0)} ms to make, ${most.milliseconds} at most`);
console.log(`sound: the engine is made in ${median.toFixed(0)} ms (median of ${made.length}, ${made[0].toFixed(0)} to ${made.at(-1).toFixed(0)}); the longest call of follow() took ${slowest.toFixed(0)} ms`);
console.log(`sound: ${chosen.length} cases in ${((performance.now() - started) / 1000).toFixed(0)} s`);
if (failures.length > 0) {
  for (const failure of failures) console.error(`sound: FAIL ${failure}`);
  process.exit(1);
}
console.log("sound: every case as it should be");
