import { generator } from "@/lib/random";
import { bake } from "./noise.ts";
import { gainNode } from "./nodes.ts";
import { echo as look } from "./voicing.ts";

/** The echo is so dark that it is worked out at every second sample and runs straight between. */
const every = 2;

/** The two sides hear the same noise from places this share of it apart. */
const apart = 0.43;

/**
 * What the open sea gives back: seeded noise that dies away, its low part long and its upper part soon, with no first
 * reflection to place a wall by. Brought to unit power over both sides, so a send's decibels are the echo's against the sound.
 */
export function bakeEcho(context: BaseAudioContext): AudioBuffer {
  const rate = context.sampleRate / every;
  const count = Math.round(look.seconds * rate);
  const pole = (frequency: number) => 1 - Math.exp((-2 * Math.PI * frequency) / rate);
  const lows = new Float32Array(count);
  const highs = new Float32Array(count);
  const random = generator(101);
  const split = pole(look.split);
  const top = pole(look.tone);
  const under = pole(look.from);
  let dark = 0;
  let darker = 0;
  let low = 0;
  let mud = 0;
  for (let i = 0; i < count; i += 1) {
    dark += top * (random() * 2 - 1 - dark);
    darker += top * (dark - darker);
    low += split * (darker - low);
    mud += under * (low - mud);
    lows[i] = low - mud;
    highs[i] = darker - low;
  }
  const swell = (time: number) => {
    let banks = 1;
    for (const [at, wide, more] of look.banks) banks += more * Math.exp(-(((time - at) / wide) ** 2));
    return (1 - Math.exp(-time / look.gathers)) * banks * Math.min((look.seconds - look.after - time) / 0.4, 1);
  };
  let power = 0;
  const buffer = bake(context, look.seconds, context.sampleRate, 2, (data, channel) => {
    const from = Math.round(channel * apart * count);
    const first = Math.round(look.after * rate);
    const fallLow = Math.exp(-6.9 / (look.low * rate));
    const fallHigh = Math.exp(-6.9 / (look.high * rate));
    /** The slow shape is worked out once in this many values. */
    const step = 64;
    let shape = 0;
    let turn = 0;
    let levelLow = 1;
    let levelHigh = 1;
    let before = 0;
    for (let i = first; i < count; i += 1) {
      if ((i - first) % step === 0) turn = (Math.max(swell((i - first + step) / rate), 0) - shape) / step;
      shape += turn;
      levelLow *= fallLow;
      levelHigh *= fallHigh;
      const place = i + from < count ? i + from : i + from - count;
      const value = shape * ((lows[place] ?? 0) * levelLow + (highs[place] ?? 0) * levelHigh);
      data[every * i - 1] = 0.5 * (before + value);
      data[every * i] = value;
      power += value * value;
      before = value;
    }
  });
  const gain = 1 / Math.sqrt(power * 0.875);
  for (const side of [buffer.getChannelData(0), buffer.getChannelData(1)]) for (let i = 0; i < side.length; i += 1) side[i] = (side[i] ?? 0) * gain;
  return buffer;
}

export type Echo = { readonly input: GainNode; readonly out: GainNode; readonly nodes: readonly AudioNode[] };

export function createEcho(context: BaseAudioContext, impulse: AudioBuffer, to: AudioNode): Echo {
  const input = gainNode(context, 1);
  const convolver = context.createConvolver();
  convolver.normalize = false;
  convolver.buffer = impulse;
  const out = gainNode(context, 1);
  input.connect(convolver).connect(out).connect(to);
  return { input, out, nodes: [input, convolver, out] };
}
