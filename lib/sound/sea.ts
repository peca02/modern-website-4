import { generator } from "@/lib/random";
import { lerp, smoothstep } from "@/lib/track";
import { lazily } from "./instrument.ts";
import type { Loops } from "./loops.ts";
import { bubble, burst, strike, type Mode } from "./modes.ts";
import { bake, bakeRound, controlLoop, loopOf, wander, wrapped } from "./noise.ts";
import { chain, drive, filterNode, follower, gainNode, gainOf, gated, panNode } from "./nodes.ts";
import type { Layer } from "./types.ts";
import { following, sea as look } from "./voicing.ts";

/** What brings each part to the level its voicing names, measured (scripts/check-sound.mjs). */
const unit = { open: gainOf(19.2), surf: gainOf(26.6), trickle: gainOf(17.8), white: gainOf(23.6), hull: gainOf(22.9), bow: gainOf(20.6) } as const;

/** Loops of water sounds hold nothing above 10 kHz. */
const waterRate = 24000;

type Wave = { breaks: number; rise: number; back: number; size: number };

function wavesOf(random: () => number, seconds: number, count: number): Wave[] {
  const { rises, back, size } = look.surf.wave;
  return Array.from({ length: count }, (_, i) => ({
    breaks: ((i + 0.5 + 0.56 * (random() - 0.5)) / count) * seconds,
    rise: lerp(rises[0], rises[1], random()),
    back: lerp(back[0], back[1], random()),
    size: lerp(size[0], size[1], random()),
  }));
}

/** The curves of one stretch of the reef: the roar of its waves, how far their spectrum stands open, and the hiss of their drawing back. */
function surfCurves(random: () => number, seconds: number, count: number): ((time: number) => number)[] {
  const waves = wavesOf(random, seconds, count);
  const rough = wander(random, seconds, 0.13);
  const swirl = wander(random, seconds, 1.1);
  const { falls } = look.surf.wave;
  const over = (part: (wave: Wave, since: number) => number) => (time: number) => {
    let sum = 0;
    for (const wave of waves) {
      const since = ((time - wave.breaks + 1.5 * seconds) % seconds) - 0.5 * seconds;
      if (since > -wave.rise && since < wave.back) sum += part(wave, since);
    }
    return sum;
  };
  const body = over(({ rise, back, size }, since) => {
    if (since < 0) return size * (1 + since / rise) ** 2.3;
    const left = 1 - since / back;
    return size * left * (Math.exp(-since / falls) + 0.22 * Math.exp(-((since - 0.12) ** 2) / 0.03));
  });
  const opening = over(({ rise, back }, since) => (since < 0 ? (1 + since / rise) ** 1.5 : (1 - since / back) ** 1.15));
  const hiss = over(({ rise, back, size }, since) => size * smoothstep(-0.8 * rise, 0.35, since) * Math.max(1 - Math.max(since, 0) / back, 0) ** 1.9);
  return [
    (time) => body(time) * (1 + 0.12 * rough(time) + 0.1 * swirl(time)),
    (time) => Math.min(opening(time), 1.1),
    (time) => hiss(time) * (1 + 0.15 * rough(time) + 0.2 * swirl(time)),
  ];
}

/** Bubbles strewn over a stretch of time, no two of a size or a loudness, the small ones the most; more of them where `flow` stands high. */
function strew(
  out: Float32Array,
  rate: number,
  random: () => number,
  seconds: number,
  each: number,
  notes: readonly [number, number],
  uneven: number,
  gain: number,
  flow: (time: number) => number = () => 1,
): void {
  const count = Math.round(seconds * each);
  for (let i = 0; i < count; i += 1) {
    const at = random() * seconds;
    const share = Math.sqrt(random());
    const frequency = notes[0] * (notes[1] / notes[0]) ** share;
    if (random() * 1.6 - 0.6 > flow(at)) continue;
    bubble(out, rate, at, frequency, gain * gainOf(-uneven * random()) * (0.4 + 0.6 * share), 0.05 + 0.3 * random());
  }
}

/** Steady noise that runs into its own start once the loop is wrapped. */
function run(out: Float32Array, rate: number, random: () => number, seconds: number, tail: number, low: number, high: number, level: (time: number) => number): void {
  burst(out, rate, random, 0, seconds + tail, low, high, (time) => {
    const ends = time < tail ? Math.sqrt(time / tail) : time > seconds ? Math.sqrt(Math.max(1 - (time - seconds) / tail, 0)) : 1;
    return ends * level(time);
  });
}

function bakeTrickle(context: BaseAudioContext): AudioBuffer {
  const { seconds, bubbles, notes, uneven, run: level } = look.trickle;
  return bakeRound(context, seconds, waterRate, (data, rate) => {
    const random = generator(41);
    const flow = wander(random, seconds, 1.7);
    wrapped(data, rate, 0.3, (long) => {
      strew(long, rate, random, seconds, bubbles, notes, uneven, 1, flow);
      run(long, rate, random, seconds, 0.3, 700, 5200, (time) => level * (1 + 0.45 * flow(time)));
    });
  });
}

function bakeHull(context: BaseAudioContext): AudioBuffer {
  const { seconds, slapEvery, plates, plateLevel, splash, run: runs, bubbles, notes } = look.hull;
  // Both sides hear the same slaps, one a little more than the other.
  const chance = generator(53);
  const slaps: { at: number; size: number; long: number; side: number }[] = [];
  for (let at = 0.4; at < seconds - 0.2; at += lerp(slapEvery[0], slapEvery[1], chance())) {
    slaps.push({ at, size: 0.25 + 0.75 * chance() ** 1.6, long: lerp(splash.seconds[0], splash.seconds[1], chance()), side: chance() * 2 - 1 });
  }
  // What runs between the slaps is made once, and each side hears another place of it.
  const running = bakeRound(context, seconds, waterRate, (data, rate) => {
    const random = generator(59);
    const flow = wander(random, seconds, 0.9);
    wrapped(data, rate, 0.3, (long) => {
      strew(long, rate, random, seconds, bubbles, notes, 24, 0.22);
      run(long, rate, random, seconds, 0.3, runs.low, runs.high, (time) => runs.level * (1 + 0.55 * flow(time)));
    });
  });
  return bake(context, seconds, waterRate, 2, (data, channel, rate) => {
    const random = generator(61 + channel);
    wrapped(data, rate, 1.6, (long) => {
      long.set(running.getChannelData(channel));
      for (const { at, size, long: lasts, side } of slaps) {
        const near = size * (1 + 0.35 * side * (channel === 0 ? -1 : 1));
        const modes = plates.map(([frequency, ring, level]): Mode => [frequency * (0.95 + 0.1 * random()), ring, level * (0.6 + 0.8 * random())]);
        strike(long, rate, at, modes, 0.006, near * plateLevel);
        burst(long, rate, random, at, lasts * 2.6, splash.low, splash.high, (time) => near * splash.level * Math.min(time / 0.035, 1) * Math.exp(-time / (lasts * 0.55)));
        strew(long.subarray(Math.round((at + 0.08) * rate)), rate, random, lasts * 2, bubbles * 1.6, notes, 18, near * 0.3);
      }
    });
  });
}

/** The sea: the wide one far off, the waves on the reef, what runs off its rock, the storm's white water, and a ship's side. */
export function createSea(context: BaseAudioContext, loops: Loops, out: AudioNode): Layer {
  const { open, surf, white, bow, wall } = look;
  const wallTone = filterNode(context, "lowpass", wall.open, -3);
  const wallGain = gainNode(context, 1);
  chain(wallTone, wallGain, out);

  const openTone = filterNode(context, "lowpass", open.tone, -3);
  const openMiddle = filterNode(context, "bandpass", open.middle.tone, open.middle.q);
  const openLow = gainNode(context, unit.open);
  const openShare = gainNode(context, unit.open * open.middle.share);
  const openGain = gainNode(context, 0);
  chain(openTone, openLow, openGain, wallTone);
  chain(openMiddle, openShare, openGain);
  const breath = gainOf(open.breath) - 1;
  drive(context, loops.wander, unit.open * breath, openLow.gain, 0);
  drive(context, loops.wander, unit.open * open.middle.share * breath, openShare.gain, 1);

  const nearTone = filterNode(context, "lowpass", surf.tone[0], -3);
  const surfGain = gainNode(context, 0);
  chain(surfGain, nearTone, wallTone);
  const surfPink = gainNode(context, unit.surf);
  const surfFoam = gainNode(context, unit.surf);
  const shares = surf.voices.map(({ seconds, waves, place, startAt }, i) => {
    const curves = controlLoop(context, seconds, surfCurves(generator(71 + i), seconds, waves), loops.started, startAt);
    const roar = filterNode(context, "lowpass", surf.body.closed, -3);
    const roarLevel = gainNode(context, 0);
    const roarShare = gainNode(context, 1);
    const hiss = filterNode(context, "highpass", surf.hiss.lowEdge * 2 ** (surf.hiss.thins / 1200), -3);
    const hissLevel = gainNode(context, 0);
    const hissShare = gainNode(context, 1);
    const pan = panNode(context, place);
    chain(surfPink, roar, roarLevel, roarShare, pan, surfGain);
    chain(surfFoam, hiss, hissLevel, hissShare, pan);
    drive(context, curves, 1, roarLevel.gain, 0);
    drive(context, curves, surf.body.opens, roar.detune, 1);
    drive(context, curves, 1, hissLevel.gain, 2);
    drive(context, curves, -surf.hiss.thins, hiss.detune, 1);
    drive(context, loops.wander, surf.wave.wanders, pan.pan, 2 + i);
    return { roar: follower(roarShare.gain, following.tone), hiss: follower(hissShare.gain, following.tone) };
  });

  const whiteTone = filterNode(context, "bandpass", white.tone, white.q);
  const whiteLow = filterNode(context, "lowpass", white.lowTone, -3);
  const whiteLowShare = gainNode(context, gainOf(white.low));
  const whiteHeaves = gainNode(context, unit.white);
  const whiteGain = gainNode(context, 0);
  chain(whiteTone, whiteHeaves, whiteGain, wallTone);
  chain(whiteLow, whiteLowShare, whiteHeaves);
  drive(context, loops.wander, unit.white * white.heaves, whiteHeaves.gain, 5);

  const trickleGain = gainNode(context, 0);
  trickleGain.connect(nearTone);
  const hullGain = gainNode(context, 0);
  hullGain.connect(wallTone);

  const bowTone = filterNode(context, "bandpass", bow.tone, bow.q);
  const bowLow = filterNode(context, "lowpass", bow.low, -3);
  const bowLowShare = gainNode(context, bow.lowShare);
  const bowFlutter = gainNode(context, unit.bow);
  const bowGain = gainNode(context, 0);
  chain(bowTone, bowFlutter, bowGain, wallTone);
  chain(bowLow, bowLowShare, bowFlutter);
  drive(context, loops.gusts.left.bend, unit.bow * bow.flutters, bowFlutter.gain);
  drive(context, loops.wander, unit.bow * bow.flutters, bowFlutter.gain, 4);

  /** A loop of a part's own runs from when it is first heard. */
  const own = (make: (context: BaseAudioContext) => AudioBuffer, level: number, to: AudioNode, again = 0) => {
    const buffer = lazily(() => make(context));
    const node = lazily(() => {
      const sum = gainNode(context, level);
      loopOf(context, buffer(), loops.started).connect(sum);
      if (again) {
        // The same loop a second time, slower: two lengths together do not come round again.
        const second = loopOf(context, buffer(), loops.started);
        second.playbackRate.value = again;
        second.connect(sum);
      }
      return sum;
    });
    return { buffer, connect: () => node().connect(to), disconnect: () => node().disconnect() };
  };
  const trickleLoop = own(bakeTrickle, unit.trickle, trickleGain);
  const hullLoop = own(bakeHull, unit.hull, hullGain, look.hull.again);

  const { pink, foam } = loops;
  const follows = {
    wall: follower(wallGain.gain, following.inside),
    wallTone: follower(wallTone.frequency, following.inside),
    openTone: follower(openTone.frequency, following.tone),
    surfTone: follower(nearTone.frequency, following.tone),
    open: gated(
      openGain.gain,
      following.level,
      () => {
        pink.connect(openTone);
        pink.connect(openMiddle);
      },
      () => {
        pink.disconnect(openTone);
        pink.disconnect(openMiddle);
      },
    ),
    surf: gated(
      surfGain.gain,
      following.level,
      () => {
        pink.connect(surfPink);
        foam.connect(surfFoam);
      },
      () => {
        pink.disconnect(surfPink);
        foam.disconnect(surfFoam);
      },
    ),
    white: gated(
      whiteGain.gain,
      following.level,
      () => {
        foam.connect(whiteTone);
        pink.connect(whiteLow);
      },
      () => {
        foam.disconnect(whiteTone);
        pink.disconnect(whiteLow);
      },
    ),
    bow: gated(
      bowGain.gain,
      following.level,
      () => {
        foam.connect(bowTone);
        pink.connect(bowLow);
      },
      () => {
        foam.disconnect(bowTone);
        pink.disconnect(bowLow);
      },
    ),
    trickle: gated(trickleGain.gain, following.level, trickleLoop.connect, trickleLoop.disconnect),
    hull: gated(hullGain.gain, following.level, hullLoop.connect, hullLoop.disconnect),
  };

  return {
    prepare: [trickleLoop.buffer, hullLoop.buffer],
    follow({ sea }, now, atOnce) {
      follows.wall(sea.wall, now, atOnce);
      follows.wallTone(sea.wallTone, now, atOnce);
      follows.open(sea.open, now, atOnce);
      follows.openTone(sea.openTone, now, atOnce);
      follows.surf(sea.surf, now, atOnce);
      follows.surfTone(sea.surfTone, now, atOnce);
      for (const share of shares) {
        share.roar(sea.surfBody, now, atOnce);
        share.hiss(sea.surfHiss, now, atOnce);
      }
      follows.trickle(sea.trickle, now, atOnce);
      follows.white(sea.white, now, atOnce);
      follows.hull(sea.hull, now, atOnce);
      follows.bow(sea.bow, now, atOnce);
    },
  };
}
