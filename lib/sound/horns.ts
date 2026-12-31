import { generator } from "@/lib/random";
import { smoothstep } from "@/lib/track";
import { lazily, type Instrument } from "./instrument.ts";
import { burst, finish } from "./modes.ts";
import { bake, wander } from "./noise.ts";
import { chain, gainNode, gainOf } from "./nodes.ts";
import type { SoundEvent } from "./types.ts";
import { shipHorn } from "./voicing.ts";

/** The horn has nothing to say above 10 kHz. */
const rate = 24000;

/** What changes slowly in it is worked out this often, in samples (2 ms), and runs straight between. */
const block = 48;

/** The share a one-pole filter at `frequency` moves toward its input with every sample. */
function pole(frequency: number): number {
  return 1 - Math.exp((-2 * Math.PI * frequency) / rate);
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

export function createShipHorn(context: BaseAudioContext): Instrument<Extract<SoundEvent, { kind: "shipHorn" }>> {
  const pipes = shipHorn.pipes.map(([note, level, place], i): Pipe => ({ make: lazily(() => pipe(801 + 10 * i, note)), level, place }));
  const blast = lazily(() => bakeShipHorn(context, pipes));
  return {
    // Each pipe is worth a step of its own.
    prepare: [...pipes.map(({ make }) => make), blast],
    play(_, stage) {
      const shot = stage.begin("shipHorn", shipHorn.echo);
      const level = shot.own(gainNode(context, gainOf(shipHorn.peak)));
      chain(shot.play(blast(), { at: shot.now }), level, shot.out);
    },
  };
}
