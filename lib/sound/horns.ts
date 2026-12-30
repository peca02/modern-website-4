import { generator } from "@/lib/random";
import { clamp01, lerp, smoothstep } from "@/lib/track";
import { lazily, type Instrument } from "./instrument.ts";
import { burst, finish } from "./modes.ts";
import { bake, bump, wander } from "./noise.ts";
import { chain, gainNode, gainOf } from "./nodes.ts";
import type { SoundEvent } from "./types.ts";
import { foghorn, shipHorn } from "./voicing.ts";

/** Neither horn has anything to say above 10 kHz. */
const rate = 24000;

/** What changes slowly in a horn is worked out this often, in samples (2 ms), and runs straight between. */
const block = 48;

/** A band-pass of unit height run over a whole sound, added to `out` times `share`: a resonance that stays where it is whatever runs through it. */
function resonate(input: Float32Array, out: Float32Array, frequency: number, q: number, share: number): void {
  const turn = (2 * Math.PI * frequency) / rate;
  const alpha = Math.sin(turn) / (2 * q);
  const gain = alpha / (1 + alpha);
  const back1 = (2 * Math.cos(turn)) / (1 + alpha);
  const back2 = (1 - alpha) / (1 + alpha);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i += 1) {
    const x = input[i] ?? 0;
    const y = gain * (x - x2) + back1 * y1 - back2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = (out[i] ?? 0) + share * y;
  }
}

/** The share a one-pole filter at `frequency` moves toward its input with every sample. */
function pole(frequency: number): number {
  return 1 - Math.exp((-2 * Math.PI * frequency) / rate);
}

/**
 * The diaphone: a slotted piston driven by compressed air chops it into pulses, high and then low, and as the air runs out
 * it slows and stalls in a grunt. The pulses run through a horn that keeps its own resonances.
 */
function bakeFoghorn(context: BaseAudioContext): AudioBuffer {
  const { high, low, grunt, change, attack, slot, rough, formants } = foghorn;
  const lowFrom = high[1];
  const gruntFrom = high[1] + low[1];
  const ends = gruntFrom + grunt.seconds;
  return bake(context, ends + 0.12, rate, 1, (data) => {
    const random = generator(701);
    const wobble = wander(random, 8, rough.every);
    const sway = wander(random, 8, 0.6);
    const stallsAt = (time: number) => smoothstep(0, 1, clamp01((time - gruntFrom) / grunt.seconds) * 1.15);
    const pitchAt = (time: number) => {
      const tone = lerp(high[0], low[0], smoothstep(lowFrom - change.seconds * 0.4, lowFrom + change.seconds * 0.6, time));
      const flat = 1 - attack.flat * Math.exp(-time / (attack.seconds * 0.42));
      return tone * flat * (grunt.to / low[0]) ** stallsAt(time) * (1 + rough.wobble * (0.6 * wobble(time) + sway(time)));
    };
    const pressureAt = (time: number) => {
      const slows = clamp01((time - gruntFrom) / grunt.seconds);
      return (
        (1 - Math.exp(-time / (attack.seconds * 0.4))) *
        smoothstep(0, attack.seconds, time + 0.02) *
        (1 - change.pressure * bump(lowFrom - change.seconds, lowFrom, lowFrom + change.seconds * 1.4, time)) *
        (1 + rough.pressure * wobble(time + 3)) *
        (1 + grunt.heaves * bump(0, 0.18, 0.75, slows)) *
        (1 - smoothstep(0.55, 1, slows))
      );
    };
    const leaves = new Float32Array(data.length);
    const hush = pole(3000);
    const { opens, closes } = slot;
    let phase = 0;
    let odd = false;
    let pitchOff = 0;
    let levelOff = 1;
    let before = 0;
    let hiss = 0;
    let pitch = pitchAt(0);
    let pressure = 0;
    for (let start = 0; start < data.length; start += block) {
      const next = (start + block) / rate;
      const pitchTurn = (pitchAt(next) - pitch) / block;
      const pressureTurn = (pressureAt(next) - pressure) / block;
      const stalls = stallsAt(next);
      const end = Math.min(start + block, data.length);
      for (let i = start; i < end; i += 1) {
        pitch += pitchTurn;
        pressure += pressureTurn;
        phase += (pitch * (1 + pitchOff)) / rate;
        if (phase >= 1) {
          phase -= 1;
          odd = !odd;
          // As it stalls the piston loses its way: cycles come uneven and every other one nearly fails.
          const loose = 1 + grunt.loose * stalls;
          pitchOff = rough.pitch * loose * (random() * 2 - 1);
          levelOff = (1 - (odd ? rough.other * (1 + 0.7 * grunt.loose * stalls) : 0)) * (1 + rough.level * Math.min(loose, 4) * (random() * 2 - 1));
        }
        const flow = phase < opens ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / opens) : phase < opens + closes ? Math.cos((Math.PI * (phase - opens)) / (2 * closes)) : 0;
        const white = random() * 2 - 1;
        hiss += hush * (white - hiss);
        const pulse = (flow * levelOff + foghorn.air * (white - 0.6 * hiss) * (0.25 + flow)) * pressure;
        // What leaves a horn is how fast the flow changes.
        leaves[i] = pulse - before;
        before = pulse;
      }
    }
    for (const [frequency, q, share] of formants) resonate(leaves, data, frequency, q, share);
    const far = pole(foghorn.tone);
    let once = 0;
    let twice = 0;
    for (let i = 0; i < data.length; i += 1) {
      once += far * (Math.tanh(8 * (data[i] ?? 0) + 0.35 * (leaves[i] ?? 0)) - once);
      twice += far * (once - twice);
      data[i] = twice;
    }
    finish(data, rate, 1);
  });
}

/** The blast, its fall and the steam after it. */
const shipHornSeconds = shipHorn.seconds + shipHorn.release + shipHorn.steam.after;

type Pipe = { readonly make: () => Float32Array; readonly level: number; readonly place: number };

/** One pipe of the whistle, by itself: its partials, uneven as steam is, and the steam that sings in it. */
function pipe(seed: number, note: number): Float32Array {
  const { partials, attack, release, sways, steam, seconds: lasts } = shipHorn;
  const random = generator(seed);
  const out = new Float32Array(Math.round(shipHornSeconds * rate));
  const drift = wander(random, 4, 0.23);
  const shiver = wander(random, 4, 0.017);
  const voices = partials.map((share, k) => ({ share, slow: wander(random, 4, sways.every * (1 + 0.3 * (k % 3))), quick: wander(random, 4, sways.quick) }));
  const levels = new Float64Array(partials.length);
  const turns = new Float64Array(partials.length);
  // The steam sings in the pipe too: noise fed back upside down after half a wave gives the odd partials alone.
  const loop = new Float32Array(Math.round(rate / note / 2));
  const soft = pole(2600);
  let head = 0;
  let turn = 0;
  let sung = 0;
  for (let start = 0; start < out.length; start += block) {
    const time = start / rate;
    const next = (start + block) / rate;
    const speaks = smoothstep(0, attack.note, next - 0.02) * (1 - smoothstep(lasts, lasts + release, next));
    voices.forEach(({ share, slow, quick }, k) => {
      // The upper partials come once the pipe is blown full.
      const to = share * speaks ** (1 + 0.35 * k) * (1 + sways.level * (1 + 0.1 * k) * (slow(next) + sways.quickShare * quick(next)));
      turns[k] = (to - (levels[k] ?? 0)) / block;
    });
    const settle = 1 - attack.flat * Math.exp(-time / attack.settles) - 0.03 * smoothstep(lasts, lasts + release, time);
    const each = (2 * Math.PI * note * settle * (1 + sways.pitch * (drift(time) + 0.6 * shiver(time)))) / rate;
    const flows = steam.sings * smoothstep(0, attack.steam, time) * (1 - smoothstep(lasts, shipHornSeconds, time)) * (1 + 0.8 * Math.exp(-time / 0.06));
    const end = Math.min(start + block, out.length);
    for (let i = start; i < end; i += 1) {
      turn += each;
      const twice = 2 * Math.cos(turn);
      let below = 0;
      let here = Math.sin(turn);
      let sum = 0;
      for (let k = 0; k < levels.length; k += 1) {
        const level = (levels[k] ?? 0) + (turns[k] ?? 0);
        levels[k] = level;
        sum += level * here;
        const above = twice * here - below;
        below = here;
        here = above;
      }
      sung += soft * ((random() * 2 - 1) * flows - 0.93 * (loop[head] ?? 0) - sung);
      loop[head] = sung;
      head = (head + 1) % loop.length;
      out[i] = sum + sung;
    }
  }
  return out;
}

/** A steam whistle of two pipes, close by: steam first, then the notes rising into place, and the deck house behind giving them back. */
function bakeShipHorn(context: BaseAudioContext, sounds: readonly Pipe[]): AudioBuffer {
  const { attack, steam, deck, seconds } = shipHorn;
  const lasts = shipHornSeconds;
  return bake(context, lasts + 0.05, rate, 2, (data, channel) => {
    for (const { make, level, place } of sounds) {
      const sound = make();
      const side = level * Math.sqrt(0.5 * (1 + place * (channel === 0 ? -1 : 1)));
      for (let i = 0; i < sound.length; i += 1) data[i] = (data[i] ?? 0) + side * (sound[i] ?? 0);
    }
    // The hiss itself, its own on each side.
    burst(data, rate, generator(851 + channel), 0, lasts, steam.low, steam.high, (time) => {
      const flows = smoothstep(0, attack.steam, time) * (1 - smoothstep(seconds, lasts, time) ** 0.5);
      return steam.level * flows * (0.55 + 0.9 * Math.exp(-time / 0.09));
    });
    // Late first, so a reflection is not itself given back.
    for (const [after, share] of deck) {
      const late = Math.round((after + 0.0007 * channel) * rate);
      for (let i = data.length - 1; i >= late; i -= 1) data[i] = (data[i] ?? 0) + share * (data[i - late] ?? 0);
    }
    finish(data, rate, 1);
  });
}

/** `before`: what its buffer is made of, when that is worth a step of its own. */
function horn<Kind extends "foghorn" | "shipHorn">(
  context: BaseAudioContext,
  kind: Kind,
  look: { readonly peak: number; readonly echo: number },
  make: () => AudioBuffer,
  before: readonly (() => void)[] = [],
): Instrument<Extract<SoundEvent, { kind: Kind }>> {
  const blast = lazily(make);
  return {
    prepare: [...before, blast],
    play(_, stage) {
      const shot = stage.begin(kind, look.echo);
      const level = shot.own(gainNode(context, gainOf(look.peak)));
      chain(shot.play(blast(), { at: shot.now }), level, shot.out);
    },
  };
}

export function createFoghorn(context: BaseAudioContext) {
  return horn(context, "foghorn", foghorn, () => bakeFoghorn(context));
}

export function createShipHorn(context: BaseAudioContext) {
  const pipes = shipHorn.pipes.map(([note, level, place], i): Pipe => ({ make: lazily(() => pipe(801 + 10 * i, note)), level, place }));
  return horn(context, "shipHorn", shipHorn, () => bakeShipHorn(context, pipes), pipes.map(({ make }) => make));
}
