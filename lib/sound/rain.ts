import { generator } from "@/lib/random";
import { lazily } from "./instrument.ts";
import type { Loops } from "./loops.ts";
import { ping } from "./modes.ts";
import { bakeRound, loopOf, wrapped } from "./noise.ts";
import { chain, drive, filterNode, gainNode, gainOf, gated } from "./nodes.ts";
import type { Layer } from "./types.ts";
import { following, rain as look } from "./voicing.ts";

const unit = { hiss: gainOf(18.8), patter: gainOf(13.5) } as const;

const dropRate = 32000;

/** One drop on stone: a click a millisecond or two long, its note the higher the finer the drop. */
export function drop(out: Float32Array, rate: number, at: number, frequency: number, gain: number): void {
  ping(out, rate, at, frequency, 1 / (0.5 / frequency + 0.0005), gain);
}

function bakePatter(context: BaseAudioContext): AudioBuffer {
  const { seconds, drops, notes, uneven, fat, fatNotes } = look.patter;
  return bakeRound(context, seconds, dropRate, (data, rate) => {
    const random = generator(83);
    wrapped(data, rate, 0.1, (long) => {
      for (let i = 0; i < seconds * drops; i += 1) {
        const [low, high] = random() < fat ? fatNotes : notes;
        const level = random();
        drop(long, rate, random() * seconds, low * (high / low) ** random(), gainOf(-uneven * level) * (low === fatNotes[0] ? 1.4 : 1));
      }
    });
  });
}

/** The rain: its wide hiss on the sea and the patter on stone near by, driven in sheets by the gusts. */
export function createRain(context: BaseAudioContext, loops: Loops, out: AudioNode): Layer {
  const { hiss, sheets } = look;
  const low = filterNode(context, "highpass", hiss.low, -3);
  const high = filterNode(context, "lowpass", hiss.high, -3);
  const hissSheets = gainNode(context, unit.hiss * (1 - sheets));
  const hissGain = gainNode(context, 0);
  chain(low, high, hissSheets, hissGain, out);
  drive(context, loops.gusts.left.strength, unit.hiss * sheets, hissSheets.gain);

  const patterSheets = gainNode(context, unit.patter * (1 - sheets));
  const patterGain = gainNode(context, 0);
  chain(patterSheets, patterGain, out);
  drive(context, loops.gusts.right.strength, unit.patter * sheets, patterSheets.gain);
  const drops = lazily(() => bakePatter(context));
  const patter = lazily(() => loopOf(context, drops(), loops.started));

  const eases = {
    hiss: gated(
      hissGain.gain,
      following.level,
      () => loops.foam.connect(low),
      () => loops.foam.disconnect(low),
    ),
    patter: gated(
      patterGain.gain,
      following.level,
      () => patter().connect(patterSheets),
      () => patter().disconnect(patterSheets),
    ),
  };
  return {
    prepare: [drops],
    follow({ rain }, now, atOnce) {
      eases.hiss(rain.hiss, now, atOnce);
      eases.patter(rain.patter, now, atOnce);
    },
  };
}
