/** One way a struck thing rings: its frequency in Hz, the seconds in which it falls to 1/e, and its level. */
export type Mode = readonly [frequency: number, seconds: number, level: number];

/** The pitch of a bending sine is set anew this often, in samples. */
const bendStep = 16;

/**
 * Adds a dying sine that begins over `begins` samples (a time constant) and whose pitch starts off by the share `bend` and
 * falls into place by `settle` a step. A turning point is cheaper than a sine a sample, and there are thousands to add.
 */
function ring(out: Float32Array, start: number, turn: number, fall: number, gain: number, begins: number, bend: number, settle: number): void {
  const end = Math.min(out.length, start + Math.ceil(-7 / Math.log(fall)));
  const begin = begins > 0 ? Math.exp(-1 / begins) : 0;
  let rise = 1;
  let x = gain;
  let y = 0;
  let off = bend;
  let i = Math.max(start, 0);
  while (i < end) {
    const bends = Math.abs(off) > 5e-4;
    const angle = turn * (1 + (bends ? off : 0));
    const c = fall * Math.cos(angle);
    const s = fall * Math.sin(angle);
    const until = bends ? Math.min(i + bendStep, end) : end;
    for (; i < until; i += 1) {
      const next = c * x - s * y;
      y = s * x + c * y;
      x = next;
      rise *= begin;
      out[i] = (out[i] ?? 0) + y * (1 - rise);
    }
    off *= settle;
  }
}

/**
 * Adds what a blow sets ringing: every mode a dying sine, begun over the time the two things touch, so nothing starts with
 * an edge that is not in the blow itself. `drop` bends the pitch: 0.3 starts 30 percent higher and falls into place within
 * `dropSeconds`, as a heavy thing does while it beds in.
 */
export function strike(
  out: Float32Array,
  rate: number,
  at: number,
  modes: readonly Mode[],
  touch: number,
  gain = 1,
  drop = 0,
  dropSeconds = 0.03,
): void {
  const settle = Math.exp(-bendStep / (dropSeconds * rate));
  for (const [frequency, seconds, level] of modes) {
    if (level === 0) continue;
    // A blow as long as `touch` hardly moves what swings faster than it.
    const share = (gain * level) / (1 + (frequency * touch * 1.4) ** 2);
    ring(out, Math.round(at * rate), (2 * Math.PI * frequency) / rate, Math.exp(-1 / (seconds * rate)), share, touch * 0.5 * rate, drop, settle);
  }
}

/** Adds a sine that dies by `damping` a second, with nothing bent and nothing begun: a drop on stone. */
export function ping(out: Float32Array, rate: number, at: number, frequency: number, damping: number, gain: number): void {
  ring(out, Math.round(at * rate), (2 * Math.PI * frequency) / rate, Math.exp(-damping / rate), gain, 0, 0, 0);
}

/** Many modes close together with no note of their own, as in a block of stone: spread evenly in octaves, each off its place by chance. */
export function cluster(
  random: () => number,
  count: number,
  from: number,
  to: number,
  look: { seconds: number; at: number; fall: number; slope: number },
): Mode[] {
  return Array.from({ length: count }, (_, i) => {
    const place = (i + 0.15 + 0.7 * random()) / count;
    const frequency = from * (to / from) ** place;
    const octaves = Math.log2(frequency / look.at);
    // Half of them begin the other way, or they would all add up to one spike.
    const way = random() < 0.5 ? -1 : 1;
    return [frequency, look.seconds * 2 ** (-look.fall * octaves), way * 10 ** ((-look.slope * octaves + 5 * (random() - 0.5)) / 20)] as const;
  });
}

/** The level of a burst is worked out this often, in samples. */
const levelStep = 24;

/**
 * Adds a burst of noise between two edges (one-pole filters), its level given over the seconds since it began: grit under a
 * stone, a splash, steam.
 */
export function burst(
  out: Float32Array,
  rate: number,
  random: () => number,
  at: number,
  seconds: number,
  low: number,
  high: number,
  level: (time: number) => number,
): void {
  const start = Math.max(Math.round(at * rate), 0);
  const end = Math.min(out.length, start + Math.round(seconds * rate));
  const open = 1 - Math.exp((-2 * Math.PI * Math.min(high, rate * 0.45)) / rate);
  const shut = 1 - Math.exp((-2 * Math.PI * low) / rate);
  let top = 0;
  let top2 = 0;
  let bottom = 0;
  let from = level(0);
  for (let block = start; block < end; block += levelStep) {
    const to = level((block + levelStep - start) / rate);
    const until = Math.min(block + levelStep, end);
    for (let i = block; i < until; i += 1) {
      top += open * (random() * 2 - 1 - top);
      top2 += open * (top - top2);
      bottom += shut * (top2 - bottom);
      out[i] = (out[i] ?? 0) + (top2 - bottom) * (from + ((to - from) * (i - block)) / levelStep);
    }
    from = to;
  }
}

/**
 * Adds a bubble closing under water: a short sine rising a little, whose damping follows from its size (Minnaert: a bubble
 * of 3 mm sounds at 1 kHz). Hundreds of them small and close are running water.
 */
export function bubble(out: Float32Array, rate: number, at: number, frequency: number, gain: number, rise = 0.12): void {
  const millimetres = 3000 / frequency;
  const damping = 130 / millimetres + 228 * millimetres ** -1.5;
  const settled = frequency * (1 + rise);
  ring(out, Math.round(at * rate), (2 * Math.PI * settled) / rate, Math.exp(-damping / rate), gain, 8, -rise, Math.exp((-bendStep * damping * 0.6) / rate));
}

/**
 * Brings the loudest sample to `peak`, takes out what lies under 20 Hz, and lets the last hundredth of a second run out to
 * nothing, so its end is no click.
 */
export function finish(data: Float32Array, rate: number, peak: number): void {
  const block = 1 - Math.exp((-2 * Math.PI * 20) / rate);
  const out = Math.min(Math.round(0.01 * rate), data.length);
  let under = 0;
  let highest = 0;
  for (let i = 0; i < data.length; i += 1) {
    const value = data[i] ?? 0;
    under += block * (value - under);
    const kept = (value - under) * Math.min((data.length - 1 - i) / out, 1);
    data[i] = kept;
    highest = Math.max(highest, Math.abs(kept));
  }
  const gain = highest > 0 ? peak / highest : 0;
  for (let i = 0; i < data.length; i += 1) data[i] = (data[i] ?? 0) * gain;
}
