import { generator } from "@/lib/random";
import { smoothstep } from "@/lib/track";
import type { Instrument } from "./instrument.ts";
import { burst, finish, strike } from "./modes.ts";
import { chain, gainNode, gainOf } from "./nodes.ts";
import type { SoundEvent } from "./types.ts";
import { flash as look } from "./voicing.ts";

const rate = 32000;

/** A breath of air that is there at once and dies twice: most of it quickly, a rest of it slowly. */
function gust({ level, begins, dies, rest, restDies }: { level: number; begins: number; dies: number; rest: number; restDies: number }): (time: number) => number {
  return (time) => level * smoothstep(0, begins, time) * Math.exp(-time / dies) + rest * Math.exp(-time / restDies);
}

/** How many of the glass's rings are worked out in one step, a few milliseconds each. */
const ringsAStep = 2;

type Making = { readonly buffer: AudioBuffer; readonly steps: readonly (() => void)[] };

/**
 * The light going out over the sea: a deep blow, a rush of air, and the lens's glass ringing after it. All of it at once
 * would hold up the page for close to half a second, so it is made in steps, in their order.
 */
function makeFlash(context: BaseAudioContext): Making {
  const { seconds, ends, blow, rush, bright, glass } = look;
  const buffer = context.createBuffer(2, Math.round(seconds * rate), rate);
  const steps = [0, 1].flatMap((side) => {
    const data = buffer.getChannelData(side);
    // The rings answer one after another at the same moments on both sides, a hair apart in pitch, so they stand wide.
    const own = generator(945 + 7 * side);
    const shared = generator(947);
    const ring = (i: number) => {
      const note = glass.from * glass.span ** ((i + shared() * 0.8) / glass.rings);
      const at = glass.after + glass.within * shared() ** 1.6;
      strike(data, rate, at, [[note * (1 + glass.apart * (own() - 0.5)), glass.dies * (glass.from / note) ** 0.5, glass.level * (0.4 + own())]], glass.touch);
    };
    return [
      () => strike(data, rate, 0.004, blow.modes, blow.touch, 1, blow.drop, blow.dropSeconds),
      () => burst(data, rate, generator(941 + side), 0, rush.seconds, rush.low, rush.high, gust(rush)),
      () => burst(data, rate, generator(943 + side), 0, bright.seconds, bright.low, bright.high, gust(bright)),
      ...Array.from({ length: Math.ceil(glass.rings / ringsAStep) }, (_, step) => () => {
        for (let i = step * ringsAStep; i < Math.min((step + 1) * ringsAStep, glass.rings); i += 1) ring(i);
      }),
      () => {
        const fades = Math.round(ends * rate);
        for (let i = 0; i < fades; i += 1) {
          const place = data.length - 1 - i;
          data[place] = (data[place] ?? 0) * (0.5 - 0.5 * Math.cos((Math.PI * i) / fades));
        }
        finish(data, rate, 1);
      },
    ];
  });
  return { buffer, steps };
}

export function createFlash(context: BaseAudioContext): Instrument<Extract<SoundEvent, { kind: "flash" }>> {
  const { buffer, steps } = makeFlash(context);
  let done = 0;
  const step = () => {
    steps[done]?.();
    done += 1;
  };
  return {
    prepare: steps.map(() => step),
    play(_, stage) {
      while (done < steps.length) step();
      const shot = stage.begin("flash", look.echo);
      const level = shot.own(gainNode(context, gainOf(look.peak)));
      chain(shot.play(buffer, { at: shot.now }), level, shot.out);
    },
  };
}
