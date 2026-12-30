import { generator } from "@/lib/random";
import { lerp } from "@/lib/track";
import { lazily, off, speedOf, type Instrument } from "./instrument.ts";
import { finish, strike, type Mode } from "./modes.ts";
import { bake } from "./noise.ts";
import { chain, filterNode, gainNode, gainOf, panNode } from "./nodes.ts";
import type { SoundEvent } from "./types.ts";
import { tick as look } from "./voicing.ts";

const rate = 48000;

function bakeTick(context: BaseAudioContext, variant: number): AudioBuffer {
  return bake(context, 0.19, rate, 1, (data) => {
    const random = generator(500 + variant);
    const uneven = ([frequency, seconds, level]: Mode): Mode => [frequency * (1 + off(random, look.off)), seconds * (0.85 + 0.3 * random()), level * (0.55 + 0.9 * random())];
    const falls = lerp(look.slip.before[0], look.slip.before[1], random());
    strike(data, rate, 0, look.click.map(uneven), look.touch.click, look.slip.level);
    strike(data, rate, falls, look.click.map(uneven), look.touch.click);
    strike(data, rate, falls + 0.0002, look.body.map(uneven), look.touch.body);
    finish(data, rate, 1);
  });
}

/** The clockwork's ratchet: a brass pawl on a steel tooth, no two alike, tighter as the weight comes up, softer let back. */
export function createTicks(context: BaseAudioContext): Instrument<Extract<SoundEvent, { kind: "tick" }>> {
  const variants = Array.from({ length: look.variants }, (_, i) => lazily(() => bakeTick(context, i)));
  const random = generator(551);
  let free = 0;
  let last = 0;
  return {
    prepare: variants,
    play({ winding, back }, stage) {
      const now = context.currentTime;
      if (now < free) return;
      const { chance, tightens } = look;
      const wound = winding / 100;
      // Alone it falls at once; in a run each is a little early or late, as the hand is.
      const at = now + (now - free < 0.25 ? chance.late * random() : 0);
      free = at + look.apart;
      last = (last + 1 + Math.floor(random() * (look.variants - 1))) % look.variants;
      const buffer = variants[last]?.();
      if (!buffer) return;
      const cents = tightens.cents * wound + (back ? look.back.cents : 0) + off(random, chance.cents);
      const level = look.peak + tightens.level * wound + (back ? look.back.level : 0) + off(random, chance.level);
      const shot = stage.begin("tick");
      const tone = shot.own(filterNode(context, "lowpass", back ? look.back.tone : look.tone, -3));
      const gain = shot.own(gainNode(context, gainOf(level)));
      const pan = shot.own(panNode(context, look.place + off(random, chance.place)));
      chain(shot.play(buffer, { at, speed: speedOf(cents) }), tone, gain, pan, shot.out);
    },
  };
}
