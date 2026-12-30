import { generator } from "@/lib/random";
import { clamp01, lerp, smoothstep } from "@/lib/track";
import type { Instrument } from "./instrument.ts";
import type { Loops } from "./loops.ts";
import { wander } from "./noise.ts";
import { chain, filterNode, gainNode, gainOf } from "./nodes.ts";
import type { Shot } from "./stage.ts";
import type { SoundEvent } from "./types.ts";
import { flame as look } from "./voicing.ts";

/** What brings the breath to its voicing's level, measured (scripts/check-sound.mjs). */
const unit = gainOf(24);

/** Values a second of the curves the flame's level is turned into. */
const steps = 120;

function curve(seconds: number, value: (time: number) => number): Float32Array<ArrayBuffer> {
  const count = Math.max(Math.round(seconds * steps), 2);
  return Float32Array.from({ length: count }, (_, i) => value((i / (count - 1)) * seconds));
}

/** The lamp's wick catching, a breath of fire that settles into a faint burn, and the puff when it dies. */
export function createFlame(context: BaseAudioContext, loops: Loops): Instrument<Extract<SoundEvent, { kind: "flame" }>> {
  const random = generator(601);
  let burning: Shot | null = null;
  return {
    prepare: [],
    play({ lit, level, seconds }, stage) {
      burning?.release(0.12);
      const shot = stage.begin("flame");
      burning = shot;
      const [slow, middle, quick] = look.flutter.turns.map((every) => wander(random, 12, every));
      const flutter = (time: number) => 1 + look.flutter.depth * ((slow?.(time) ?? 0) * 0.5 + (middle?.(time) ?? 0) * 0.35 + (quick?.(time) ?? 0) * 0.25);
      const lasts = lit ? seconds + look.burn.seconds : seconds;
      const settles = (time: number) => lerp(1, look.burn.share, smoothstep(0.35, seconds + 0.6, time)) * (1 - smoothstep(seconds, lasts, time));
      const height = (time: number) => (lit ? level(Math.min(time, seconds)) * settles(time) : level(time) * clamp01(time / 0.025));
      const tones = lit ? look.tone : look.dying.tone;
      const gain = shot.own(context.createGain());
      const tone = shot.own(context.createBiquadFilter());
      tone.type = "bandpass";
      tone.Q.value = look.q;
      // A curve must not begin before the last value a param was given, so the time is taken only here.
      const now = context.currentTime;
      const to = unit * gainOf(look.level + (lit ? 0 : look.dying.level));
      gain.gain.setValueCurveAtTime(
        curve(lasts, (time) => to * height(time) * flutter(time)),
        now,
        lasts,
      );
      tone.frequency.setValueCurveAtTime(
        curve(lasts, (time) => (lit ? lerp(tones[0], tones[1], Math.min(height(time) * 1.4, 1)) : lerp(tones[1], tones[0], level(time)))),
        now,
        lasts,
      );
      const edge = shot.own(filterNode(context, "highpass", look.edge.low, -3));
      const edgeShare = shot.own(gainNode(context, look.edge.share));
      const until = now + lasts;
      const pink = shot.play(loops.buffers.pink, { at: now, until, loop: true, offset: random() * 8 });
      const foam = shot.play(loops.buffers.foam, { at: now, until, loop: true, offset: random() * 6 });
      chain(pink, tone, gain, shot.out);
      chain(foam, edge, edgeShare, gain);
      if (!lit) return;
      const { catches } = look;
      const push = shot.own(filterNode(context, "lowpass", catches.note, 3));
      const pushed = shot.own(context.createGain());
      pushed.gain.setValueCurveAtTime(
        curve(catches.seconds, (time) => to * gainOf(catches.level) * Math.sin(Math.PI * (time / catches.seconds) ** 0.55) ** 2),
        now,
        catches.seconds,
      );
      chain(pink, push, pushed, shot.out);
    },
  };
}
