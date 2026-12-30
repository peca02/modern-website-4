import { generator } from "@/lib/random";
import { lazily, off, speedOf, type Instrument } from "./instrument.ts";
import { burst, cluster, finish, strike, type Mode } from "./modes.ts";
import { bake } from "./noise.ts";
import { chain, filterNode, gainNode, gainOf, panNode } from "./nodes.ts";
import type { SoundEvent } from "./types.ts";
import { part as look } from "./voicing.ts";

const rate = 48000;
const materials = ["timber", "iron"] as const;

function bakePart(context: BaseAudioContext, material: (typeof materials)[number], variant: number): AudioBuffer {
  return bake(context, material === "iron" ? 0.6 : 0.35, rate, 1, (data) => {
    const random = generator(400 + 20 * materials.indexOf(material) + variant);
    const { rustle } = look[material];
    const modes =
      material === "iron"
        ? cluster(random, look.iron.modes.modes, look.iron.modes.from, look.iron.modes.to, look.iron.modes)
        : look.timber.modes.map(([frequency, seconds, level]): Mode => [frequency * (1 + off(random, look.off)), seconds, level * (0.6 + 0.8 * random())]);
    const touch = material === "iron" ? look.iron.modes.touch : look.timber.touch;
    strike(data, rate, 0, modes, touch);
    // The other end comes down a moment later.
    strike(data, rate, 0.012 + 0.014 * random(), modes, touch, 0.35);
    burst(data, rate, random, 0, rustle.seconds * 3, rustle.low, rustle.high, (time) => rustle.level * Math.exp(-time / (rustle.seconds * 0.6)));
    finish(data, rate, 1);
  });
}

/** A board or a piece of furniture set down, and iron set in its place: both softer than any stone. */
export function createParts(context: BaseAudioContext): Instrument<Extract<SoundEvent, { kind: "part" }>> {
  const made = {
    timber: Array.from({ length: look.variants }, (_, i) => lazily(() => bakePart(context, "timber", i))),
    iron: Array.from({ length: look.variants }, (_, i) => lazily(() => bakePart(context, "iron", i))),
  };
  const random = generator(451);
  let free = 0;
  let last = 0;
  return {
    prepare: [...made.timber, ...made.iron],
    play({ material }, stage) {
      const now = context.currentTime;
      if (now < free) return;
      const { chance } = look;
      const at = now + chance.late * random();
      free = at + look.apart;
      last = (last + 1 + Math.floor(random() * (look.variants - 1))) % look.variants;
      const buffer = made[material][last]?.();
      if (!buffer) return;
      const shot = stage.begin("part");
      const tone = shot.own(filterNode(context, "lowpass", look[material].tone, -3));
      const level = shot.own(gainNode(context, gainOf(look.peak[material] + off(random, chance.level))));
      const pan = shot.own(panNode(context, off(random, chance.place)));
      chain(shot.play(buffer, { at, speed: speedOf(off(random, chance.cents)) }), tone, level, pan, shot.out);
    },
  };
}
