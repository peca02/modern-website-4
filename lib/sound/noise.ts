import { generator } from "@/lib/random";
import { smoothstep } from "@/lib/track";

/** The level every noise loop is brought to, so a gain means the same whatever it is fed with (−20 dB). */
const loudness = 0.1;

/** Seconds over which a loop's end runs into its start. */
const seam = 0.25;

/** The right side hears the same loop from this share of it on: by then the noise has nothing in common with itself. */
const apart = 0.43;

export type Fill = (data: Float32Array, channel: number, rate: number) => void;

/** A buffer whose channels `fill` writes, each on its own. */
export function bake(context: BaseAudioContext, seconds: number, rate: number, channels: number, fill: Fill): AudioBuffer {
  const buffer = context.createBuffer(channels, Math.round(seconds * rate), rate);
  for (let channel = 0; channel < channels; channel += 1) fill(buffer.getChannelData(channel), channel, rate);
  return buffer;
}

/** A loop made once and heard by the right side from another place of it than by the left: two sides for the work of one. */
export function bakeRound(context: BaseAudioContext, seconds: number, rate: number, fill: (data: Float32Array, rate: number) => void): AudioBuffer {
  const left = new Float32Array(Math.round(seconds * rate));
  fill(left, rate);
  const from = Math.round(left.length * apart);
  return bake(context, seconds, rate, 2, (data, channel) => {
    if (channel === 0) data.set(left);
    else {
      data.set(left.subarray(from));
      data.set(left.subarray(0, from), left.length - from);
    }
  });
}

function level(data: Float32Array, to: number): void {
  let sum = 0;
  let square = 0;
  for (let i = 0; i < data.length; i += 1) {
    const value = data[i] ?? 0;
    sum += value;
    square += value * value;
  }
  const mean = sum / data.length;
  const gain = to / Math.sqrt(square / data.length - mean * mean);
  for (let i = 0; i < data.length; i += 1) data[i] = ((data[i] ?? 0) - mean) * gain;
}

/** A loop of filtered noise: `make` writes a little more than the loop, whose end is then crossfaded into its start. */
function noiseLoop(context: BaseAudioContext, seconds: number, rate: number, make: (data: Float32Array) => void): AudioBuffer {
  const over = Math.round(seam * rate);
  return bakeRound(context, seconds, rate, (data) => {
    const long = new Float32Array(data.length + over);
    make(long);
    data.set(long.subarray(0, data.length));
    for (let i = 0; i < over; i += 1) {
      const share = i / over;
      data[i] = Math.sqrt(share) * (long[i] ?? 0) + Math.sqrt(1 - share) * (long[data.length + i] ?? 0);
    }
    level(data, loudness);
  });
}

/** Wind and distant water hold next to nothing above 10 kHz. */
const pinkRate = 24000;
/** Under this many Hz no speaker plays, but the limiter would hear it. */
const pinkFrom = 50;

/** Pink noise (Paul Kellet's filter for 48 kHz, close enough an octave down): air in motion, and the sea from far off. */
export function pinkLoop(context: BaseAudioContext, seconds: number, seed: number): AudioBuffer {
  return noiseLoop(context, seconds, pinkRate, (data) => {
    const random = generator(seed);
    const block = 1 - Math.exp((-2 * Math.PI * pinkFrom) / pinkRate);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let under = 0;
    let deeper = 0;
    for (let i = 0; i < data.length; i += 1) {
      const white = random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      const pink = b0 + b1 + b2 + white * 0.1848;
      under += block * (pink - under);
      const once = pink - under;
      deeper += block * (once - deeper);
      data[i] = once - deeper;
    }
  });
}

const foamRate = 32000;

/**
 * Broken water: white noise that comes in grains, as foam does close to: every couple of milliseconds the noise is a little
 * louder or softer, by chance, and here and there a bubble bursts louder.
 */
export function foamLoop(context: BaseAudioContext, seconds: number, seed: number): AudioBuffer {
  const grain = Math.round(0.0021 * foamRate);
  const roughness = 0.9;
  return noiseLoop(context, seconds, foamRate, (data) => {
    const random = generator(seed);
    let from = 1;
    let to = 1;
    for (let start = 0; start < data.length; start += grain) {
      from = to;
      const chance = random();
      to = Math.exp(roughness * (chance + random() - 1)) * (chance > 0.985 ? 1.9 : 1);
      const end = Math.min(start + grain, data.length);
      for (let i = start; i < end; i += 1) data[i] = (random() * 2 - 1) * (from + ((to - from) * (i - start)) / grain);
    }
  });
}

/** A smooth random curve from −1 to 1 that closes on itself after `seconds`, with a new turn about every `every` seconds. */
export function wander(random: () => number, seconds: number, every: number): (time: number) => number {
  const count = Math.max(Math.round(seconds / every), 3);
  // Two knots of the end stand before the start and two of the start after the end, so no place needs a look round it.
  const knots = new Float64Array(count + 4);
  for (let i = 0; i < count; i += 1) knots[i + 1] = random() * 2 - 1;
  knots[0] = knots[count] ?? 0;
  for (let i = 1; i < 4; i += 1) knots[count + i] = knots[i] ?? 0;
  return (time) => {
    const x = ((time / seconds) % 1) * count;
    const i = Math.floor(x);
    const t = x - i;
    const a = knots[i] ?? 0;
    const b = knots[i + 1] ?? 0;
    const c = knots[i + 2] ?? 0;
    const d = knots[i + 3] ?? 0;
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  };
}

/** Several such curves on top of each other, the slow ones the largest. */
export function wanders(random: () => number, seconds: number, parts: readonly (readonly [every: number, share: number])[]): (time: number) => number {
  const curves = parts.map(([every, share]) => ({ curve: wander(random, seconds, every), share }));
  return (time) => {
    let sum = 0;
    for (let i = 0; i < curves.length; i += 1) {
      const part = curves[i];
      if (part) sum += part.share * part.curve(time);
    }
    return sum;
  };
}

/** Control loops are written at the lowest rate every browser takes and played at a quarter of it: 2000 values a second. */
const controlRate = 8000;
const controlSpeed = 0.25;
/** The curves are worked out this many values apart (16 ms) and run straight between. */
const controlStep = 32;

/** A curve that is asked for more than once at the same places, worked out once. */
export function kept(curve: (time: number) => number, seconds: number): (time: number) => number {
  const each = controlStep / (controlRate * controlSpeed);
  const values = Float64Array.from({ length: Math.ceil(seconds / each) + 1 }, (_, i) => curve(i * each));
  return (time) => values[Math.round(time / each)] ?? 0;
}

/**
 * Slow curves as a looping source, one channel each, to connect to gains and filter frequencies: they run in the audio
 * thread, so the sound goes on however long the page is busy. Each curve must close on itself after `seconds`.
 */
export function controlLoop(context: BaseAudioContext, seconds: number, curves: readonly ((time: number) => number)[], started: AudioBufferSourceNode[], startAt = 0): ChannelSplitterNode {
  const buffer = bake(context, seconds * controlSpeed, controlRate, curves.length, (data, channel) => {
    const curve = curves[channel];
    if (!curve) return;
    const first = curve(0);
    let from = first;
    for (let i = 0; i < data.length; i += controlStep) {
      const next = i + controlStep;
      const to = next < data.length ? curve(next / (controlRate * controlSpeed)) : first;
      const end = Math.min(next, data.length);
      const turn = (to - from) / controlStep;
      for (let k = i; k < end; k += 1) data[k] = from + turn * (k - i);
      from = to;
    }
  });
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.playbackRate.value = controlSpeed;
  const split = context.createChannelSplitter(curves.length);
  source.connect(split);
  source.start(0, startAt * controlSpeed);
  started.push(source);
  return split;
}

/** Starts a loop and adds it to those that run until the engine is taken down. */
export function loopOf(context: BaseAudioContext, buffer: AudioBuffer, started: AudioBufferSourceNode[]): AudioBufferSourceNode {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.start();
  started.push(source);
  return source;
}

/** Fills a loop with sounds that may run past its end: `make` writes `tail` seconds more, which are added to the start. */
export function wrapped(data: Float32Array, rate: number, tail: number, make: (long: Float32Array) => void): void {
  const long = new Float32Array(data.length + Math.round(tail * rate));
  make(long);
  data.set(long.subarray(0, data.length));
  for (let i = data.length; i < long.length; i += 1) data[i - data.length] = (data[i - data.length] ?? 0) + (long[i] ?? 0);
}

/** One bump: 0 at `from`, 1 at `top`, 0 at `to`, smooth at all three. */
export function bump(from: number, top: number, to: number, time: number): number {
  return time < top ? smoothstep(from, top, time) : 1 - smoothstep(top, to, time);
}
