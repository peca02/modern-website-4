import { thresholds } from "@/lib/beats";
import { clamp01, lerp, sample, smoothstep, type Key } from "@/lib/track";
import { gainOf } from "./nodes.ts";
import type { SoundState } from "./types.ts";
import { rain, room, sea, walls, wind } from "./voicing.ts";

/** Everything the continuous layers are driven by: gains, filter frequencies in Hz, and shares from 0 to 1. */
export type Levels = {
  /** How far the visitor stands inside the granite, 0 to 1, and how much of what is round them there is glass. */
  inside: number;
  glass: number;
  sea: {
    /** What comes through the walls. */
    wall: number;
    wallTone: number;
    open: number;
    openTone: number;
    surf: number;
    surfTone: number;
    surfBody: number;
    surfHiss: number;
    trickle: number;
    white: number;
    hull: number;
    bow: number;
  };
  wind: { wall: number; wallTone: number; level: number; tone: number; gusts: number; tones: { level: number; note: number; q: number }[] };
  room: { level: number; warmth: number };
  rain: { hiss: number; patter: number };
};

export function createLevels(): Levels {
  return {
    inside: 0,
    glass: 0,
    sea: { wall: 1, wallTone: 0, open: 0, openTone: 0, surf: 0, surfTone: 0, surfBody: 0, surfHiss: 0, trickle: 0, white: 0, hull: 0, bow: 0 },
    wind: { wall: 1, wallTone: 0, level: 0, tone: 0, gusts: 0, tones: wind.tones.map(() => ({ level: 0, note: 0, q: 1 })) },
    room: { level: 0, warmth: 0 },
    rain: { hiss: 0, patter: 0 },
  };
}

type Span = readonly [from: number, to: number];

function over([from, to]: Span, value: number): number {
  return smoothstep(from, to, value);
}

/** Between two frequencies, evenly in octaves. */
function between(from: number, to: number, share: number): number {
  return from * (to / from) ** share;
}

function decibels(factor: number): number {
  return 20 * Math.log10(Math.max(factor, 1e-6));
}

/** The Q at which a tone's level is measured (wind.ts unit): the narrower a tone, the less of the noise is left in it. */
const levelQ = 34;

/** A track of notes: each holds until the next one's place. */
function noteAt(keys: readonly Key[], position: number): number {
  return sample(keys, position, "step");
}

type Wall = { readonly granite: { readonly level: number; readonly tone: number }; readonly glass: { readonly level: number; readonly tone: number }; readonly open: number };

function wallLevel(wall: Wall, inside: number, glass: number): number {
  return gainOf(inside * lerp(wall.granite.level, wall.glass.level, glass));
}

function wallTone(wall: Wall, inside: number, glass: number): number {
  return between(wall.open, between(wall.granite.tone, wall.glass.tone, glass), inside);
}

/** The levels of the continuous layers, from the state alone; fills `out` and allocates nothing when one is given. */
export function levelsAt(state: SoundState, out: Levels = createLevels()): Levels {
  const { position, height, distance, storm } = state;
  const inside = over(walls.goesIn, position) * (1 - over(walls.goesOut, position));
  const glass = over(walls.lantern, position);
  out.inside = inside;
  out.glass = glass;

  const { open, surf, trickle, white, hull, bow, wall } = sea;
  const doublings = Math.log2(Math.max(state.sea, 0.1));
  // How near the eye is to the reef's own water: it goes with the height and with the distance.
  const high = over(surf.fadesOver, height);
  const away = decibels(surf.near / Math.max(distance, surf.near)) * 0.6;
  const reef = 1 - over(surf.goneOver, distance);
  const covered = over(surf.covers, state.tide);
  const aboard =
    smoothstep(thresholds.aboard[0] - hull.comesOver, thresholds.aboard[0], position) *
    (1 - smoothstep(thresholds.aboard[1], thresholds.aboard[1] + hull.comesOver, position));
  out.sea.wall = wallLevel(wall, inside, glass);
  out.sea.wallTone = wallTone(wall, inside, glass);
  out.sea.open = gainOf(lerp(open.level + open.perDoubling * doublings + sample(open.along, position), open.storm.level, storm.sea));
  out.sea.openTone = between(open.tone, open.storm.tone, storm.sea);
  out.sea.surf = reef * gainOf(surf.level + surf.perDoubling * doublings + surf.storm * storm.sea + surf.highLevel * high + away);
  out.sea.surfTone = between(surf.tone[0], surf.tone[1], high);
  out.sea.surfBody = lerp(surf.body.atLow, surf.body.atHigh, covered);
  out.sea.surfHiss = lerp(surf.hiss.atLow, surf.hiss.atHigh, covered);
  out.sea.trickle = reef * (1 - over(trickle.bares, state.tide)) * (1 - inside) * gainOf(trickle.level + surf.highLevel * high + away);
  out.sea.white = storm.sea * gainOf(white.level) * lerp(1, 0.5, over(white.nearTo, distance));
  out.sea.hull = aboard * gainOf(hull.level);
  out.sea.bow = aboard * clamp01(state.way) * gainOf(bow.level);

  out.wind.wall = wallLevel(wind.wall, inside, glass);
  out.wind.wallTone = wallTone(wind.wall, inside, glass);
  out.wind.level = gainOf(lerp(sample(wind.level, position), wind.storm.level, storm.sky));
  out.wind.tone = between(sample(wind.tone, position), wind.storm.tone, storm.sky);
  out.wind.gusts = lerp(sample(wind.gusts, position), wind.storm.gusts, storm.sky);
  for (let i = 0; i < wind.tones.length; i += 1) {
    const tone = wind.tones[i];
    const to = out.wind.tones[i];
    if (!tone || !to) continue;
    to.note = noteAt(tone.note, position);
    to.q = to.note / noteAt(tone.width, position);
    to.level = Math.sqrt(to.q / levelQ) * Math.max(gainOf(sample(tone.level, position)), storm.sky * storm.sky * gainOf(tone.storm));
  }

  const furnished = over(room.furnished, position);
  out.room.level = inside * gainOf(room.level + room.lantern * glass);
  out.room.warmth = furnished;

  out.rain.hiss = storm.rain * gainOf(rain.hiss.level);
  out.rain.patter = storm.rain * gainOf(rain.patter.level) * (1 - over(white.nearTo, distance));
  return out;
}
