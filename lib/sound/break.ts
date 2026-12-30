import { strikeToFace } from "@/lib/lighthouse/storm";
import { generator } from "@/lib/random";
import { lerp } from "@/lib/track";
import { lazily, off, speedOf, type Instrument } from "./instrument.ts";
import type { Loops } from "./loops.ts";
import { finish, strike } from "./modes.ts";
import { bake } from "./noise.ts";
import { chain, filterNode, gainNode, gainOf, panNode } from "./nodes.ts";
import { drop } from "./rain.ts";
import { shape } from "./stage.ts";
import type { SoundEvent } from "./types.ts";
import { breaks as look } from "./voicing.ts";

/** What brings a whole break to its voicing's level, measured (scripts/check-sound.mjs). */
const unit = { water: gainOf(20), thud: gainOf(4), spray: gainOf(13) } as const;

function bakeThud(context: BaseAudioContext): AudioBuffer {
  const { seconds, modes, touch, drop: bend, dropSeconds } = look.thud;
  return bake(context, seconds, 24000, 1, (data, _, rate) => {
    strike(data, rate, 0, modes, touch, 1, bend, dropSeconds);
    finish(data, rate, 1);
  });
}

/** What was thrown up coming down again: thousands of drops, the heavy ones together, the last ones singly. */
function bakeSpray(context: BaseAudioContext): AudioBuffer {
  const { seconds, drops, notes, thins } = look.spray;
  return bake(context, seconds, 32000, 2, (data, channel, rate) => {
    const random = generator(901 + channel);
    for (let i = 0; i < drops; i += 1) {
      // Fewer and fewer: the share still in the air falls by the same part in every stretch of time.
      const late = -Math.log(1 - random() * (1 - Math.exp(-thins))) / thins;
      const at = 0.02 + late * (seconds - 0.05);
      const frequency = notes[0] * (notes[1] / notes[0]) ** (0.75 * random() + 0.25 * late);
      drop(data, rate, at, frequency, gainOf(-20 * random()) * Math.min(at / 0.35, 1) * (1 - 0.75 * late));
    }
    finish(data, rate, 1);
  });
}

/** A filter whose frequency `shape` runs: nothing sets it before, or that value would come after the shape's first. */
function shapedFilter(context: BaseAudioContext, type: BiquadFilterType, q: number): BiquadFilterNode {
  const node = context.createBiquadFilter();
  node.type = type;
  node.Q.value = q;
  return node;
}

/** A storm crest on the tower: it rises, strikes, climbs the wall, and what it threw falls back for seconds after. */
export function createBreak(context: BaseAudioContext, loops: Loops): Instrument<Extract<SoundEvent, { kind: "break" }>> {
  const thud = lazily(() => bakeThud(context));
  const spray = lazily(() => bakeSpray(context));
  return {
    prepare: [thud, spray],
    play({ strength, age, id }, stage) {
      const random = generator(1000 + id);
      const { chance, crash, climb, runoff, rise } = look;
      const shot = stage.begin("break", look.echo + 6 * (strength - 1));
      const { now } = shot;
      /** The moment it strikes. */
      const zero = now + strikeToFace - age;
      const size = lerp(0.62, 1, strength);
      const level = gainOf(lerp(look.level + look.smallest, look.level, Math.sqrt(strength)) + off(random, chance.level));
      const speed = speedOf(off(random, chance.cents) - 200 * (strength - 0.5));
      const ends = zero + runoff.seconds * size;
      if (ends <= now + 0.05) return;
      const pan = shot.own(panNode(context, off(random, chance.place)));
      pan.connect(shot.out);
      const foam = shot.play(loops.buffers.foam, { at: now, until: ends, loop: true, offset: random() * 7, speed });
      const pink = shot.play(loops.buffers.pink, { at: now, until: ends, loop: true, offset: random() * 10, speed });
      const both = shot.own(gainNode(context, unit.water * level));
      foam.connect(both);
      pink.connect(both);

      const crashTone = shot.own(shapedFilter(context, "lowpass", -3));
      const [bright, dull, dark] = crash.tone;
      const [struck, falls, gone] = crash.times;
      shape(crashTone.frequency, now, zero, [
        [-strikeToFace, rise.tone[0]],
        [-0.02, rise.tone[1]],
        [struck * 0.4, bright * lerp(0.35, 1, strength)],
        [falls * size, dull],
        [gone * size, dark],
      ]);
      const crashLevel = shot.own(context.createGain());
      const before = gainOf(rise.level);
      const body: (readonly [number, number])[] = [
        [-strikeToFace, 0],
        [-0.03, before],
        [0.016 + 0.05 * (1 - strength), 1],
      ];
      // More of the crest arrives behind its front, in clumps.
      const clumps = Array.from({ length: Math.round(crash.clumps * strength) }, () => lerp(crash.within[0], crash.within[1], random())).sort((a, b) => a - b);
      let last = 0.03;
      for (const at of clumps) {
        if (at < last + 0.05) continue;
        const fallen = Math.exp(-at / 0.36);
        body.push([at - 0.018, fallen * 0.8], [at, Math.min(fallen + crash.clump * (0.5 + random()) * fallen, 1)]);
        last = at;
      }
      body.push([falls * size, 0.16], [gone * size, 0.03], [gone * size + 0.5, 0]);
      shape(crashLevel.gain, now, zero, body);
      chain(both, crashTone, crashLevel, pan);

      const climbTone = shot.own(shapedFilter(context, "bandpass", 0.7));
      shape(climbTone.frequency, now, zero, [
        [0, climb.tone[0]],
        [climb.seconds * size * 0.8, climb.tone[1]],
      ]);
      const climbLevel = shot.own(context.createGain());
      shape(
        climbLevel.gain,
        now,
        zero,
        [
          [0.02, 0],
          [climb.top * size, 1],
          [climb.seconds * 0.7 * size, 0.4],
          [climb.seconds * size, 0],
        ],
        gainOf(climb.level) * strength,
      );
      chain(both, climbTone, climbLevel, pan);

      const runTone = shot.own(filterNode(context, "bandpass", runoff.tone * speed, 0.8));
      const runLevel = shot.own(context.createGain());
      shape(
        runLevel.gain,
        now,
        zero,
        [
          [0.2, 0],
          [runoff.from * size, 0.7],
          [runoff.top * size, 1],
          [runoff.seconds * 0.7 * size, 0.25],
          [runoff.seconds * size - 0.02, 0],
        ],
        gainOf(runoff.level) * lerp(0.6, 1, strength),
      );
      chain(both, runTone, runLevel, pan);

      const falling = zero + look.spray.starts * size;
      if (falling > now) {
        const sprayLevel = shot.own(gainNode(context, unit.spray * level * gainOf(look.spray.level) * strength));
        chain(shot.play(spray(), { at: falling, speed: speedOf(off(random, chance.cents)) / size }), sprayLevel, shot.out);
      }
      if (zero > now) {
        const thudLevel = shot.own(gainNode(context, unit.thud * level * gainOf(look.thud.level) * strength ** look.thud.needs));
        chain(shot.play(thud(), { at: zero, speed: lerp(1.35, 1, strength) * speed }), thudLevel, shot.out);
      }
    },
  };
}
