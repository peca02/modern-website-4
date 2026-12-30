import { chain, gainNode } from "./nodes.ts";
import { master as look } from "./voicing.ts";

export type Master = {
  readonly input: GainNode;
  /** Eases everything on or off and returns the seconds it takes. */
  turn(on: boolean): number;
  /** Whether nothing gets through at this moment. */
  muted(now: number): boolean;
  readonly nodes: readonly AudioNode[];
};

/** The curve's values: enough that its straight part is straight and its bend smooth. */
const values = 4097;
/** A shaper takes nothing beyond 1, so what runs into it is halved and its curve stands for twice the way. */
const reach = 2;

function clipCurve(): Float32Array<ArrayBuffer> {
  const { from, to } = look.clip;
  return Float32Array.from({ length: values }, (_, i) => {
    const x = reach * ((2 * i) / (values - 1) - 1);
    const size = Math.abs(x);
    return size <= from ? x : Math.sign(x) * (from + (to - from) * Math.tanh((size - from) / (to - from)));
  });
}

/**
 * The gain a compressor adds of its own by the standard: the inverse of what its curve leaves of a full-scale signal, to
 * the power of 0.6. The knee leaves as much as a straight compression from about a third of its width on (measured: with
 * this a quiet sound comes out as loud as it went in, within 0.1 dB).
 */
function makeUp(): number {
  const { threshold, knee, ratio } = look.limiter;
  const reduced = (threshold + knee / 3) * (1 - 1 / ratio);
  return 10 ** ((-0.6 * reduced) / 20);
}

/** The way out of all sound: on and off, then a limiter that only the loudest moments touch, then a soft edge nothing passes. */
export function createMaster(context: BaseAudioContext): Master {
  const input = gainNode(context, 0);
  const limiter = context.createDynamicsCompressor();
  const { threshold, knee, ratio, attack, release } = look.limiter;
  limiter.threshold.value = threshold;
  limiter.knee.value = knee;
  limiter.ratio.value = ratio;
  limiter.attack.value = attack;
  limiter.release.value = release;
  const level = gainNode(context, 1 / (makeUp() * reach));
  const clip = context.createWaveShaper();
  clip.curve = clipCurve();
  chain(input, limiter, level, clip, context.destination);

  /** The way it is on now: from a gain at a time to another. */
  const way = { from: 0, to: 0, at: 0, seconds: 0 };
  const valueAt = (now: number) => {
    const share = way.seconds > 0 ? Math.min((now - way.at) / way.seconds, 1) : 1;
    return way.from + (way.to - way.from) * share;
  };
  return {
    input,
    nodes: [input, limiter, level, clip],
    turn(on) {
      const now = context.currentTime;
      const from = valueAt(now);
      const to = on ? 1 : 0;
      const seconds = on ? look.on : look.off;
      input.gain.cancelScheduledValues(now);
      input.gain.setValueAtTime(from, now);
      input.gain.linearRampToValueAtTime(to, now + seconds);
      Object.assign(way, { from, to, at: now, seconds });
      return seconds;
    },
    muted: (now) => way.to === 0 && now >= way.at + way.seconds,
  };
}
