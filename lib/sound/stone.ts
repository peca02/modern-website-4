import { generator } from "@/lib/random";
import { clamp01, lerp } from "@/lib/track";
import { lazily, off, speedOf, type Instrument } from "./instrument.ts";
import { burst, cluster, finish, strike, type Mode } from "./modes.ts";
import { bake, wander } from "./noise.ts";
import { chain, filterNode, gainNode, gainOf, panNode } from "./nodes.ts";
import type { SoundEvent } from "./types.ts";
import { closingStone, stone as look } from "./voicing.ts";

/** Nothing in stone on stone lies above 10 kHz. */
const rate = 32000;

type Knock = { modes: number; from: number; to: number; seconds: number; at: number; fall: number; slope: number; touch: number };
type Thump = { notes: readonly number[]; seconds: number; level: number; drop: number; dropSeconds: number };

function knock(out: Float32Array, random: () => number, at: number, gain: number, look: Knock, thump: Thump): void {
  strike(out, rate, at, cluster(random, look.modes, look.from, look.to, look), look.touch, gain);
  const low = thump.notes.map((frequency, i): Mode => [frequency * (0.95 + 0.1 * random()), thump.seconds * 0.85 ** i, thump.level * 0.8 ** i]);
  strike(out, rate, at, low, look.touch * 1.6, gain, thump.drop, thump.dropSeconds);
}

function bakeStone(context: BaseAudioContext, variant: number): AudioBuffer {
  return bake(context, 0.55, rate, 1, (data) => {
    const random = generator(200 + variant);
    knock(data, random, 0, 1, look.knock, look.thump);
    knock(data, random, lerp(look.second.after[0], look.second.after[1], random()), look.second.level, look.knock, look.thump);
    const { grit } = look;
    // Grit crushed under the stone: it crackles, and it is over with the blow.
    const crackle = wander(random, 0.3, 0.004);
    burst(data, rate, random, 0.002, grit.seconds * 2.2, grit.low, grit.high, (time) => grit.level * Math.exp(-time / (grit.seconds * 0.4)) * Math.max(0.35 + crackle(time), 0) * 1.6);
    finish(data, rate, 1);
  });
}

function bakeClosing(context: BaseAudioContext): AudioBuffer {
  const { scrape, seat, dust } = closingStone;
  return bake(context, closingStone.seconds, rate, 1, (data) => {
    const random = generator(301);
    knock(data, random, 0, 1, closingStone.knock, closingStone.thump);
    knock(data, random, 0.013, 0.5, closingStone.knock, closingStone.thump);
    // It grips and slips down the joint, a tooth at a time, each slip a small knock of the block itself.
    const teeth = wander(random, 1, 1 / scrape.teeth);
    const inScrape = (time: number) => Math.sin(Math.PI * clamp01(time / scrape.seconds)) ** 0.7;
    burst(data, rate, random, scrape.from, scrape.seconds, scrape.low, scrape.high, (time) => scrape.level * inScrape(time) * Math.max(0.3 + 1.1 * teeth(time), 0));
    for (let at = 0; at < scrape.seconds; at += lerp(0.5, 1.6, random()) / scrape.teeth) {
      knock(data, random, scrape.from + at, 0.05 * inScrape(at) * (0.4 + random()), { ...closingStone.knock, modes: 9, from: 300, seconds: 0.012 }, { ...closingStone.thump, level: 0 });
    }
    knock(data, random, seat.at, seat.level, closingStone.knock, closingStone.thump);
    burst(data, rate, random, dust.from, dust.seconds, dust.low, dust.high, (time) => dust.level * Math.min(time / 0.06, 1) * Math.exp(-time / (dust.seconds * 0.22)) * (1 - time / dust.seconds));
    finish(data, rate, 1);
  });
}

/** Granite set on granite. In a time-lapse, where hundreds are set in a second, only a few sound, softer and shorter. */
export function createStones(context: BaseAudioContext): Instrument<Extract<SoundEvent, { kind: "stone" }>> {
  const variants = Array.from({ length: look.variants }, (_, i) => lazily(() => bakeStone(context, i)));
  const closing = lazily(() => bakeClosing(context));
  const random = generator(251);
  /** Stones a second over the last half second or so, and when the next may sound. */
  const crowd = { count: 0, at: 0, seconds: 0.5 };
  let free = 0;
  let last = 0;
  return {
    prepare: [...variants, closing],
    play({ weight, closing: isClosing }, stage) {
      const now = context.currentTime;
      if (isClosing) {
        const shot = stage.begin("stone", closingStone.echo);
        const level = shot.own(gainNode(context, gainOf(closingStone.peak)));
        chain(shot.play(closing(), { at: now }), level, shot.out);
        return;
      }
      crowd.count = crowd.count * Math.exp((crowd.at - now) / crowd.seconds) + 1;
      crowd.at = now;
      const { chance, burst: many } = look;
      const crowded = Math.min(Math.max(Math.log2(crowd.count / crowd.seconds / many.dense), 0), many.doublings);
      if (now < free) return;
      const at = now + Math.min(crowded, 1) * chance.late * random();
      free = at + lerp(many.apart[0], many.apart[1], random());
      // Never the same stone twice running.
      last = (last + 1 + Math.floor(random() * (variants.length - 1))) % variants.length;
      const buffer = variants[last]?.();
      if (!buffer) return;
      const heavier = Math.log2(weight / look.weight);
      const speed = Math.min(Math.max(2 ** (-look.scale * heavier), look.speeds[0]), look.speeds[1]) * speedOf(off(random, chance.cents));
      const level = gainOf(look.peak + look.perDoubling * heavier - many.softer * crowded + off(random, chance.level));
      const lasts = Math.max((buffer.duration / speed) * 2 ** -crowded, many.shortest);
      const shot = stage.begin("stone");
      const tone = shot.own(filterNode(context, "lowpass", look.tone * speed * 2 ** (-0.25 * Math.min(crowded, 3)), -3));
      const gain = shot.own(gainNode(context, level));
      const pan = shot.own(panNode(context, off(random, chance.place)));
      if (crowded > 0) {
        gain.gain.setValueAtTime(level, at + lasts * 0.4);
        gain.gain.exponentialRampToValueAtTime(level * 0.001, at + lasts);
        gain.gain.linearRampToValueAtTime(0, at + lasts + 0.005);
      }
      chain(shot.play(buffer, { at, speed, until: at + lasts + 0.01 }), tone, gain, pan, shot.out);
    },
  };
}
