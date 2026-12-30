import { generator } from "@/lib/random";
import { controlLoop, foamLoop, kept, loopOf, pinkLoop, wander, wanders } from "./noise.ts";
import { gainNode } from "./nodes.ts";
import { wind } from "./voicing.ts";

/** The gusts on one side: how far they bend a note, about −1 to 1, and as gains for the wind and for what it makes sound. */
export type Gusts = { readonly bend: AudioNode; readonly strength: AudioNode; readonly tones: AudioNode };

/**
 * What the continuous layers share: two noises and the slow curves that move them. The curves' lengths have no common
 * measure with each other nor with the noises, so what is heard together does not come round again for hours.
 */
export type Loops = {
  readonly pink: AudioBufferSourceNode;
  readonly foam: AudioBufferSourceNode;
  readonly gusts: { readonly left: Gusts; readonly right: Gusts };
  /** Six independent curves from −1 to 1 that turn every eight seconds or so. */
  readonly wander: ChannelSplitterNode;
  /** Every loop that runs, those of single layers too, to be stopped together. */
  readonly started: AudioBufferSourceNode[];
  readonly buffers: { readonly pink: AudioBuffer; readonly foam: AudioBuffer };
};

const noises = { pink: 9.7, foam: 7.3 } as const;
const slow = { seconds: 61.3, every: 7.7, outputs: 6 } as const;

/** A shaper takes nothing beyond 1: the gusts' curves run through it at a fraction of their size. */
const reach = 2.5;
const values = 1025;

/**
 * Two loops of gusts of different lengths, added: each alone would bring its strongest gust round every minute, where a
 * visitor notices it; together they never repeat. How strong a gust is follows from the same sum as its note, so the two
 * cannot come apart.
 */
function gustsOf(context: BaseAudioContext, random: () => number, started: AudioBufferSourceNode[]): Loops["gusts"] {
  const { gust, toneGust } = wind;
  const parts = gust.loops.map(({ seconds, startAt }) => {
    const turns = (scale: number) => gust.turns.map(([every, share]) => [every, (share * scale) / Math.sqrt(gust.loops.length)] as const);
    const shared = wanders(random, seconds, turns(1 - gust.apart));
    const sides = [0, gust.across].map((late) => {
      const own = wanders(random, seconds, turns(gust.apart));
      return kept((time) => shared(time - late + seconds) + own(time), seconds);
    });
    return { sides, seconds, split: controlLoop(context, seconds, sides, started, startAt) };
  });
  /** `depth` decibels from a lull to a height of one, no more than `most` of it; what runs through it stays as loud on the whole. */
  const swelling = (depth: number, most: number) => {
    const height = (value: number) => 10 ** ((Math.min(value, most) * depth) / 40);
    let power = 0;
    const [first, second] = parts;
    const draws = 4000;
    for (let i = 0; i < draws; i += 1) {
      const value = (first?.sides[0]?.((i / draws) * first.seconds) ?? 0) + (second?.sides[0]?.(((i * 0.618) % 1) * second.seconds) ?? 0);
      power += height(value) ** 2 / draws;
    }
    return Float32Array.from({ length: values }, (_, i) => height(reach * ((2 * i) / (values - 1) - 1)) / Math.sqrt(power));
  };
  const curves = { strength: swelling(gust.level, reach), tones: swelling(toneGust.level, toneGust.most) };
  const on = (side: number): Gusts => {
    const bend = gainNode(context, 1);
    for (const { split } of parts) split.connect(bend, side);
    const input = gainNode(context, 1 / reach);
    bend.connect(input);
    const shaped = (curve: Float32Array<ArrayBuffer>) => {
      const shaper = context.createWaveShaper();
      shaper.curve = curve;
      input.connect(shaper);
      return shaper;
    };
    return { bend, strength: shaped(curves.strength), tones: shaped(curves.tones) };
  };
  return { left: on(0), right: on(1) };
}

export function createLoops(context: BaseAudioContext): Loops {
  const started: AudioBufferSourceNode[] = [];
  const buffers = { pink: pinkLoop(context, noises.pink, 11), foam: foamLoop(context, noises.foam, 23) };
  const random = generator(31);
  return {
    buffers,
    started,
    pink: loopOf(context, buffers.pink, started),
    foam: loopOf(context, buffers.foam, started),
    gusts: gustsOf(context, random, started),
    wander: controlLoop(
      context,
      slow.seconds,
      Array.from({ length: slow.outputs }, () => wander(random, slow.seconds, slow.every)),
      started,
    ),
  };
}
