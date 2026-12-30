import type { Loops } from "./loops.ts";
import { chain, drive, filterNode, follower, gainNode, gainOf, gated, panNode } from "./nodes.ts";
import type { Layer } from "./types.ts";
import { following, wind as look } from "./voicing.ts";

/** What brings the wind and its tones to the levels their voicing names, measured (scripts/check-sound.mjs). */
const unit = { wind: gainOf(18.7), tones: gainOf(38.5) } as const;

/** The wind: a broad rush, its note once on each side, and what it makes sound; the gusts raise level and note together. */
export function createWind(context: BaseAudioContext, loops: Loops, out: AudioNode): Layer {
  const { air, voice, gust, toneGust, wall } = look;
  const { gusts, pink } = loops;
  const wallTone = filterNode(context, "lowpass", wall.open, -3);
  const wallGain = gainNode(context, 1);
  chain(wallTone, wallGain, out);
  const level = gainNode(context, 0);
  level.connect(wallTone);

  const sides = context.createChannelSplitter(2);
  const merge = context.createChannelMerger(2);
  merge.connect(level);
  // Left and right change places, so the wind has nothing in common with the sea, which hears the same noise.
  const swapped = context.createChannelMerger(2);
  sides.connect(swapped, 0, 1);
  sides.connect(swapped, 1, 0);
  const airTone = filterNode(context, "bandpass", 0, air.q);
  const airGust = gainNode(context, 0);
  const airShare = gainNode(context, unit.wind * air.share);
  chain(swapped, airTone, airGust, airShare, level);
  drive(context, gusts.left.bend, gust.bend * 0.5, airTone.detune);

  const voices = [gusts.left, gusts.right].map(({ bend, strength }, side) => {
    const tone = filterNode(context, "bandpass", 0, voice.q);
    const swell = gainNode(context, 0);
    const share = gainNode(context, unit.wind * voice.share);
    sides.connect(tone, 1 - side);
    chain(tone, swell, share);
    share.connect(merge, 0, side);
    drive(context, bend, gust.bend, tone.detune);
    return { tone, swell, strength };
  });

  /** Each part's own level gives way to the gusts' by their depth, so a steady wind and a gusty one are as loud. */
  const steady = [airGust, ...voices.map(({ swell }) => swell)].map(({ gain }) => follower(gain, following.tone));
  const gusty = [
    drive(context, gusts.left.strength, 0, airGust.gain),
    ...voices.map(({ swell, strength }) => drive(context, strength, 0, swell.gain)),
  ].map(({ gain }) => follower(gain, following.tone));
  const notes = voices.map(({ tone }) => follower(tone.frequency, following.tone));
  const airNote = follower(airTone.frequency, following.tone);

  const tones = look.tones.map(({ place }, i) => {
    const side = i % 2;
    const own = side === 0 ? gusts.left : gusts.right;
    const tone = filterNode(context, "bandpass", 1000, 10);
    const swell = gainNode(context, 0);
    const pan = panNode(context, place);
    const share = gainNode(context, 0);
    chain(tone, swell, share, pan, wallTone);
    drive(context, own.bend, toneGust.bend, tone.detune);
    drive(context, own.tones, unit.tones, swell.gain);
    return {
      note: follower(tone.frequency, following.tone),
      width: follower(tone.Q, following.tone),
      level: gated(
        share.gain,
        following.level,
        () => sides.connect(tone, side),
        () => sides.disconnect(tone, side),
      ),
    };
  });

  const follows = {
    wall: follower(wallGain.gain, following.inside),
    wallTone: follower(wallTone.frequency, following.inside),
    level: gated(
      level.gain,
      following.level,
      () => pink.connect(sides),
      () => pink.disconnect(sides),
    ),
  };

  return {
    prepare: [],
    follow({ wind }, now, atOnce) {
      follows.wall(wind.wall, now, atOnce);
      follows.wallTone(wind.wallTone, now, atOnce);
      follows.level(wind.level, now, atOnce);
      for (const ease of steady) ease(1 - wind.gusts, now, atOnce);
      for (const ease of gusty) ease(wind.gusts, now, atOnce);
      for (const ease of notes) ease(wind.tone, now, atOnce);
      airNote(wind.tone * air.toneShare, now, atOnce);
      for (let i = 0; i < tones.length; i += 1) {
        const tone = tones[i];
        const to = wind.tones[i];
        if (!tone || !to) continue;
        tone.level(to.level, now, atOnce);
        tone.note(to.note, now, atOnce);
        tone.width(to.q, now, atOnce);
      }
    },
  };
}
