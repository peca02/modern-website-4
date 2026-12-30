import { at, holdfastAt, roomsAt, thresholds, towerClosing } from "@/lib/beats";
import type { Key } from "@/lib/track";

/**
 * How every sound is voiced, one object a sound: the numbers to turn when a sound is too loud, too high, too long or of the
 * wrong character. The sounds' own files hold how it is made of them. Levels are in decibels: those of the sea, the wind,
 * the room, the rain and the flame are about what the part measures by itself on the K-weighted scale (LUFS), so two parts
 * of −30 make −27 together; a `peak` is the loudest sample. Frequencies are in Hz, times in seconds, bends in cents (1200
 * an octave), places from −1 (left) to 1 (right). After a change run scripts/check-sound.mjs.
 */

/** Seconds a continuous layer takes to follow the story (time constants). */
export const following = { level: 0.35, tone: 0.45, inside: 0.3 } as const;

export const sea = {
  /** The wide sea far off: a low roar of its own `tone`, and a share of its middle, which small speakers can play. */
  open: {
    level: -35,
    /** Decibels a doubling of the waves adds. */
    perDoubling: 3.5,
    /**
     * Decibels off the level along the story: with the wind gone the sea lies quieter under First light; in the calm a low
     * swell is all there is to hear.
     */
    along: [
      [at("night", 0.85), 0],
      [at("first-light", 0.12), -1.5],
      [at("first-light", 0.95), -1.5],
      [at("landfall", 0.2), 0],
      [holdfastAt(0.5), 0],
      [holdfastAt(0.69), 1.5],
    ] satisfies readonly Key[],
    tone: 430,
    middle: { tone: 620, q: 0.45, share: 1 },
    /** Decibels it breathes up and down by, slowly. */
    breath: 3.2,
    storm: { level: -29, tone: 320 },
  },
  /** Single waves on the reef. */
  surf: {
    level: -32,
    perDoubling: 5,
    /** The eye's height over which the near part fades and dulls, and what is left of it at the top. */
    fadesOver: [9, 45],
    highLevel: -17,
    /** Distances: no softer up to the first, gone between the second and the third. */
    near: 34,
    goneOver: [150, 400],
    /** The upper edge of the near sea's spectrum, low down and from the gallery. */
    tone: [11000, 1300],
    /** The roar of the wave: closed as it comes, open as it breaks (cents above `closed`). */
    body: { closed: 230, opens: 4700, atLow: 0.82, atHigh: 1 },
    /** The hiss of it drawing back over the rock, thinning out upward. */
    hiss: { lowEdge: 1150, thins: 2100, atLow: 1.1, atHigh: 0.5 },
    /** The tide over which the reef's bare rock goes under. */
    covers: [0.2, 0.85],
    /** The storm throws it on the reef harder. */
    storm: 1,
    voices: [
      { seconds: 43.1, waves: 2, place: -0.42, startAt: 2.4 },
      { seconds: 53.9, waves: 3, place: 0.12, startAt: 31.2 },
      { seconds: 61.7, waves: 3, place: 0.5, startAt: 12.6 },
    ],
    /** One wave: it rises, breaks and draws back within these seconds, and is this large. */
    wave: { rises: [1.6, 3], back: [3.8, 6.8], size: [0.55, 1], falls: 0.7, wanders: 0.35 },
  },
  /** Water running off bare rock and dripping into its pools, at low water. */
  trickle: {
    level: -42,
    bares: [0.14, 0.55],
    seconds: 13.3,
    /** Bubbles a second, their notes, and how unevenly loud they are (decibels). */
    bubbles: 110,
    notes: [620, 5200],
    uneven: 24,
    /** The running water between them. */
    run: 0.09,
  },
  /** The storm's white water: a dark, broken rush without a pause, heaving with the seas. */
  white: { level: -30, tone: 850, q: 0.45, low: -6, lowTone: 260, heaves: 0.5, nearTo: [130, 700] },
  /** Aboard: the water slapping and running along the ship's side, close by. */
  hull: {
    level: -37,
    comesOver: 0.05,
    seconds: 16.3,
    slapEvery: [2.2, 6],
    /** It runs twice at once, the second time at this speed. */
    again: 0.83,
    /** The plates answer a slap. */
    plates: [
      [88, 0.07, 1],
      [143, 0.06, 0.8],
      [236, 0.045, 0.6],
      [371, 0.034, 0.45],
      [592, 0.022, 0.28],
      [905, 0.014, 0.15],
    ],
    plateLevel: 0.5,
    splash: { low: 320, high: 3600, seconds: [0.25, 0.8], level: 0.75 },
    run: { low: 420, high: 2400, level: 0.1 },
    bubbles: 30,
    notes: [420, 2600],
  },
  /** With way on her: the bow wave's rush. */
  bow: { level: -27, tone: 1050, q: 0.4, low: 300, lowShare: 0.6, flutters: 0.35 },
  /** Through 1 to 2 m of granite, and at the top through the lantern's panes. */
  wall: { granite: { level: -11, tone: 330 }, glass: { level: -8, tone: 700 }, open: 18000 },
} as const;

/** Where the visitor passes through the door, comes up into the lantern, and is out through the lens. */
export const walls = {
  goesIn: [at("climb", 0.14), at("climb", 0.2)],
  lantern: [at("climb", 0.84), at("climb", 0.91)],
  goesOut: [at("night", 0), at("night", 0.13)],
} as const;

/** A level that is no sound at all (nodes.ts silent). */
const never = -90;

export const wind = {
  /** The level of the whole wind along the story, before the storm. */
  level: [
    [at("low-water", 0), -47],
    [at("low-water", 0.8), -45],
    [at("foundation", 0.2), -39],
    [at("courses", 0), -36],
    [at("courses", 0.9), -33],
    [at("shaft", 0.9), -31],
    [roomsAt(0), -31],
    // Between the rooms' walls, over the open cut.
    [roomsAt(0.05), -34],
    [roomsAt(0.62), -34],
    [towerClosing[1], -36],
    [at("lantern", 0.06), -32],
    [at("lantern", 0.9), -32],
    [at("climb", 0.08), -34],
    [at("night", 0), -37],
    [at("night", 0.4), -36.5],
    [at("night", 0.85), -39],
    // First light falls still: the ratchet, the flame and the horn stand in silence.
    [at("first-light", 0.12), -46],
    [at("first-light", 0.95), -48],
    [at("landfall", 0.2), -40],
    [thresholds.aboard[0], -37.5],
    [at("holdfast", 0.02), -37],
    [holdfastAt(0.69), -44],
    [holdfastAt(0.8), -50],
  ] satisfies readonly Key[],
  /** The note of the moving air itself. */
  tone: [
    [at("low-water", 0), 300],
    [at("foundation", 0.2), 380],
    [at("courses", 0.5), 430],
    [at("shaft", 0.9), 520],
    [roomsAt(0.05), 400],
    [roomsAt(0.62), 400],
    [towerClosing[1], 300],
    [at("lantern", 0.06), 540],
    [at("climb", 0), 520],
    [at("night", 0.13), 640],
    [at("night", 0.8), 600],
    [at("first-light", 0.12), 420],
    [at("landfall", 0.2), 430],
    [at("holdfast", 0.02), 460],
    [holdfastAt(0.69), 330],
  ] satisfies readonly Key[],
  /** How much of it comes in gusts, 0 to 1. */
  gusts: [
    [at("low-water", 0), 0.45],
    [at("courses", 0), 0.6],
    [at("shaft", 0.9), 0.8],
    [roomsAt(0.05), 0.65],
    [at("lantern", 0.06), 0.8],
    [at("night", 0.13), 0.7],
    [at("first-light", 0.12), 0.5],
    [thresholds.aboard[0], 0.75],
    [holdfastAt(0.69), 0.5],
  ] satisfies readonly Key[],
  storm: { level: -25, tone: 470, gusts: 0.85 },
  /** The broad rush in the ears under the wind's own note, and that note, once on each side. */
  air: { q: 0.35, share: 0.75, toneShare: 0.8 },
  voice: { q: 2.1, share: 1 },
  /** A gust: decibels between a lull and its height, and how far it raises the note (cents). */
  gust: {
    level: 19,
    bend: 1000,
    /** Two loops of gusts on top of each other: their seconds, and where each starts. */
    loops: [
      { seconds: 43.7, startAt: 5 },
      { seconds: 59.9, startAt: 21 },
    ],
    /** A new turn every so many seconds, and its share: the swing of it, the gusts, the buffets, the flutter. */
    turns: [
      [11.7, 0.36],
      [5.1, 0.6],
      [2.3, 0.42],
      [0.9, 0.18],
      [0.35, 0.07],
    ],
    /** Seconds a gust takes from the left ear to the right, and how much the right has of its own. */
    across: 0.6,
    apart: 0.3,
  },
  /**
   * What the wind makes sound, as notes over the story: narrow noise, heard only in the gusts. A place takes a note over
   * while its level is nothing, so no note is ever heard sliding from one place to the next. `width` in Hz: the narrower,
   * the closer to a whistle; the wider, the closer to breath.
   */
  tones: [
    {
      place: -0.45,
      /** The cut tower as the neck of a bottle; the railing; the shrouds; the tower in the storm. */
      note: [
        [roomsAt(0), 214],
        [at("lantern", 0), 1480],
        [at("landfall", 0.1), 587],
        [at("holdfast", 0.05), 296],
      ],
      width: [
        [roomsAt(0), 26],
        [at("lantern", 0), 52],
        [at("landfall", 0.1), 24],
        [at("holdfast", 0.05), 46],
      ],
      level: [
        [roomsAt(0.03), never],
        [roomsAt(0.1), -48],
        [roomsAt(0.62), -48],
        [towerClosing[1], never],
        [at("lantern", 0.12), never],
        [at("lantern", 0.24), -50],
        [at("climb", 0), -50],
        [at("climb", 0.1), never],
        [at("landfall", 0.3), never],
        [thresholds.aboard[0], -48],
        [at("landfall", 0.93), -48],
        [at("holdfast", 0.02), never],
      ],
      storm: -32.5,
    },
    {
      place: 0.5,
      note: [
        [at("lantern", 0), 1910],
        [at("night", 0), 1240],
        [at("landfall", 0.1), 912],
        [at("holdfast", 0.05), 352],
      ],
      width: [
        [at("lantern", 0), 60],
        [at("night", 0), 60],
        [at("landfall", 0.1), 30],
        [at("holdfast", 0.05), 58],
      ],
      level: [
        [at("lantern", 0.12), never],
        [at("lantern", 0.24), -53],
        [at("climb", 0), -53],
        [at("climb", 0.1), never],
        [at("night", 0.05), never],
        [at("night", 0.2), -52],
        [at("night", 0.8), -54],
        [at("first-light", 0.05), never],
        [at("landfall", 0.3), never],
        [thresholds.aboard[0], -50],
        [at("landfall", 0.93), -50],
        [at("holdfast", 0.02), never],
      ],
      storm: -34.5,
    },
    {
      place: 0.1,
      note: [
        [at("landfall", 0.1), 1330],
        [at("holdfast", 0.05), 618],
      ],
      width: [
        [at("landfall", 0.1), 38],
        [at("holdfast", 0.05), 80],
      ],
      level: [
        [at("landfall", 0.3), never],
        [thresholds.aboard[0], -54],
        [at("landfall", 0.93), -54],
        [at("holdfast", 0.02), never],
      ],
      storm: -40.5,
    },
  ],
  /**
   * The tones wait for the gusts: decibels between a lull and a height, the gust at which they are at their loudest, and
   * their bend (cents).
   */
  toneGust: { level: 40, most: 1.1, bend: 420 },
  /** Through the granite, and at the lantern's panes. */
  wall: { granite: { level: -15, tone: 260 }, glass: { level: -12, tone: 620 }, open: 18000 },
} as const;

export const room = {
  /** Heard mainly because the wind has gone. */
  level: -40,
  /** The furnished rooms take a little of its middle away and leave it warmer. */
  furnished: [at("climb", 0.3), at("climb", 0.5)],
  warmer: -5,
  /** In the lantern, under glass, it is thinner. */
  lantern: -4,
  /** A room 4.5 m across and 3.4 to 4.7 m high, its lowest strong resonances a laptop still plays: [Hz, Q, share]. */
  resonances: [
    [121, 2.6, 0.75],
    [193, 3, 0.75],
    [274, 3.2, 0.7],
    [418, 3, 0.55],
  ],
  still: { tone: 700, share: 0.28 },
  /** Decibels it moves by, slowly. */
  breath: 1.6,
} as const;

export const rain = {
  /** The wide hiss on the sea. */
  hiss: { level: -33, low: 1400, high: 7200 },
  /** Nearer, on stone: single drops, heavy ones among them. */
  patter: {
    level: -36,
    seconds: 9.1,
    drops: 420,
    notes: [1500, 7500],
    uneven: 26,
    /** One drop in so many falls fat and low. */
    fat: 0.045,
    fatNotes: [420, 1300],
  },
  /** Driven in sheets: how much of it comes with the gusts, 0 to 1. */
  sheets: 0.7,
} as const;

export const stone = {
  /** The loudest sample of a stone of `weight` tonnes, and what a doubling of its weight adds (decibels). */
  peak: -7.5,
  weight: 2.75,
  perDoubling: 1.5,
  /** Heavier is lower and longer: its speed falls with this power of its weight, within these limits. */
  scale: 0.3,
  speeds: [0.76, 1.5],
  /** Variants made; each stone takes one and turns it a little. */
  variants: 6,
  /** The knock: modes of a block bedded in its seat, strongly damped, close together so none is a note. */
  knock: { modes: 26, from: 170, to: 4200, seconds: 0.027, at: 300, fall: 0.45, slope: 3, touch: 0.0005 },
  /** The thump under it, falling into place. */
  thump: { notes: [78, 124], seconds: 0.045, level: 0.95, drop: 0.45, dropSeconds: 0.025 },
  /** One edge meets the seat first, the rest a moment later, softer. */
  second: { after: [0.009, 0.019], level: 0.4 },
  grit: { low: 1300, high: 5600, seconds: 0.11, level: 1 },
  /** The faces it is laid between take the edge off. */
  tone: 6000,
  /** No two alike: cents, decibels, seconds late, places. */
  chance: { cents: 160, level: 2.5, late: 0.03, place: 0.38 },
  /**
   * In a time-lapse: at least so many seconds apart; from `dense` stones a second on each is softer (decibels a doubling, for
   * so many doublings) and shorter, down to `shortest`.
   */
  burst: { apart: [0.075, 0.13], dense: 3, softer: 2.2, doublings: 5, shortest: 0.07 },
} as const;

/** The last stone, dropping its last centimetres into its dovetail. */
export const closingStone = {
  peak: -4,
  seconds: 1.9,
  knock: { modes: 28, from: 130, to: 3400, seconds: 0.044, at: 300, fall: 0.48, slope: 1.6, touch: 0.0006 },
  thump: { notes: [58, 86, 127], seconds: 0.085, level: 0.8, drop: 0.5, dropSeconds: 0.035 },
  /** The scrape down the joint, stone on stone, and the seat at its end. */
  scrape: { from: 0.05, seconds: 0.27, low: 420, high: 3400, level: 1.1, teeth: 74 },
  seat: { at: 0.325, level: 0.42 },
  /** Dust and air pressed out of the joint. */
  dust: { from: 0.08, seconds: 1.5, low: 900, high: 3600, level: 0.13 },
  echo: -19,
} as const;

export const part = {
  /** Quieter than the stones. */
  peak: { timber: -14, iron: -17 },
  variants: 4,
  timber: {
    modes: [
      [163, 0.026, 0.8],
      [241, 0.026, 0.9],
      [338, 0.024, 0.85],
      [471, 0.02, 0.75],
      [667, 0.016, 0.6],
      [918, 0.012, 0.45],
      [1290, 0.009, 0.32],
      [1840, 0.006, 0.2],
    ],
    touch: 0.0012,
    rustle: { low: 500, high: 2600, seconds: 0.05, level: 0.5 },
    tone: 3200,
  },
  iron: {
    modes: { modes: 19, from: 280, to: 5200, seconds: 0.05, at: 400, fall: 0.42, slope: 1.4, touch: 0.0005 },
    rustle: { low: 1200, high: 5000, seconds: 0.03, level: 0.18 },
    tone: 5200,
  },
  /** How far a variant's modes lie off, as a share; then what each one played adds: cents, decibels, places. */
  off: 0.05,
  chance: { cents: 130, level: 3, late: 0.02, place: 0.3 },
  apart: 0.07,
} as const;

export const tick = {
  peak: -14.5,
  variants: 9,
  /** The brass pawl on the steel tooth. */
  click: [
    [1870, 0.009, 0.5],
    [2740, 0.0075, 0.8],
    [3910, 0.006, 0.75],
    [5480, 0.0042, 0.5],
    [7350, 0.003, 0.3],
  ],
  /** The iron case and the floor under it. */
  body: [
    [205, 0.017, 0.3],
    [338, 0.015, 0.42],
    [547, 0.013, 0.42],
    [823, 0.013, 0.36],
    [1260, 0.01, 0.3],
  ],
  touch: { click: 0.00012, body: 0.0007 },
  /** The pawl slips off one tooth just before it falls on the next. */
  slip: { before: [0.007, 0.012], level: 0.2 },
  off: 0.045,
  /** The weight comes up and the train tightens: cents by a full wind, and decibels. */
  tightens: { cents: 170, level: 1.5 },
  back: { cents: -420, level: -7, tone: 2600 },
  tone: 9500,
  chance: { cents: 70, level: 2.5, late: 0.012, place: 0.06 },
  place: 0.05,
  apart: 0.034,
} as const;

export const flame = {
  /** The loudest of the catching and of the dying, K-weighted. */
  level: -31,
  /** The breath: noise round this note, which opens with the flame. */
  tone: [210, 620],
  q: 0.5,
  /** Its brighter edge. */
  edge: { low: 1500, share: 0.16 },
  /** The gas catching: a soft push of air, decibels over the breath. */
  catches: { level: 3, seconds: 0.4, note: 150 },
  /** How deep the fire flutters, and how fast. */
  flutter: { depth: 0.45, turns: [0.32, 0.11, 0.05] },
  /** The burn it settles into, as a share, and the seconds in which that fades out. */
  burn: { share: 0.22, seconds: 3.6 },
  dying: { level: -3, tone: [520, 170] },
} as const;

export const foghorn = {
  /** The loudest sample. */
  peak: -11,
  /** Decibels of the echo over the water. */
  echo: -11,
  /** The first tone, the second, and the grunt as the air runs out: [Hz, seconds]. */
  high: [252, 1.05],
  low: [181, 2.1],
  /** The grunt ends on this note; the air heaves once more in it, and the piston runs this much looser. */
  grunt: { to: 66, seconds: 0.68, heaves: 0.35, loose: 7 },
  /** From one tone to the other: seconds, and how far the pressure drops. */
  change: { seconds: 0.11, pressure: 0.45 },
  /** The piston gathers speed: seconds to full pressure, and the share it starts flat by. */
  attack: { seconds: 0.15, flat: 0.16 },
  /** The slots: the shares of a cycle in which they open and close. */
  slot: { opens: 0.34, closes: 0.13 },
  /**
   * Nothing turns evenly: cycle to cycle the pitch and level differ by chance, every other cycle is weaker, the pressure
   * wobbles.
   */
  rough: { pitch: 0.006, level: 0.09, other: 0.07, wobble: 0.004, pressure: 0.07, every: 0.13 },
  air: 0.1,
  /** The horn itself, which does not move with the tone: [Hz, Q, share]. */
  formants: [
    [196, 1.6, 1],
    [410, 2.6, 0.85],
    [690, 3.2, 0.8],
    [1080, 3.6, 0.72],
    [1720, 3.6, 0.55],
    [2650, 3.2, 0.36],
  ],
  /** 90 m of night air. */
  tone: 4600,
} as const;

export const shipHorn = {
  peak: -9,
  echo: -13,
  seconds: 1.2,
  /** Two pipes of one whistle side by side: [Hz, level, place]. */
  pipes: [
    [138, 1, -0.12],
    [164.5, 0.72, 0.14],
  ],
  /** Pipes closed at one end: the odd partials lead. */
  partials: [1, 0.2, 0.66, 0.17, 0.46, 0.14, 0.33, 0.11, 0.24, 0.09, 0.17, 0.07, 0.12, 0.06, 0.09, 0.05, 0.065, 0.04, 0.05],
  /** The steam comes first, then the note, starting flat. */
  attack: { steam: 0.03, note: 0.12, flat: 0.075, settles: 0.075 },
  release: 0.17,
  /** Steam is never even: every partial sways by itself, slowly and with a rough edge, and the note drifts. */
  sways: { level: 0.2, every: 0.11, quick: 0.012, quickShare: 1.1, pitch: 0.003 },
  /** The steam itself: its hiss, what of it sings in the pipes, and the seconds it still escapes. */
  steam: { level: 1.3, low: 700, high: 5200, sings: 0.55, after: 0.4 },
  /** The deck house behind the visitor gives it back: [seconds, level]. */
  deck: [
    [0.0092, 0.3],
    [0.0171, 0.22],
    [0.0263, 0.13],
  ],
} as const;

export const breaks = {
  /** A whole break's blow on the K-weighted scale, by itself; what a small one loses. */
  level: -18,
  smallest: -17,
  /** The crest rising on the tower: over the last part of its way. */
  rise: { tone: [240, 1100], level: -12 },
  /** The blow: its low modes, felt in the stone; a small sea has none of it. */
  thud: {
    level: 0,
    needs: 1.4,
    seconds: 1.3,
    modes: [
      [41, 0.2, 0.62],
      [58, 0.17, 0.8],
      [83, 0.13, 0.85],
      [126, 0.1, 0.8],
      [188, 0.08, 0.72],
      [271, 0.06, 0.6],
      [396, 0.045, 0.46],
      [583, 0.033, 0.32],
      [870, 0.023, 0.2],
    ],
    touch: 0.0013,
    drop: 0.35,
    dropSeconds: 0.05,
  },
  /** The crash: broken water, dense, closing as it falls; more of it comes after in clumps. */
  crash: { tone: [7200, 1500, 420], times: [0.05, 0.75, 2.3], clumps: 4, within: [0.09, 0.62], clump: 0.55 },
  /** The water climbing the wall and torn off by the wind. */
  climb: { level: -8, tone: [520, 2500], top: 0.5, seconds: 1.7 },
  /** The spray falling back: heavy at first, then drops. */
  spray: { level: -7, seconds: 5.2, starts: 0.55, drops: 2600, notes: [900, 9000], thins: 4.2 },
  /** The run-off down the granite. */
  runoff: { level: -17, tone: 780, from: 1.3, top: 2.4, seconds: 6 },
  echo: -14,
  chance: { cents: 220, level: 1.5, place: 0.22 },
} as const;

/** The open sea's answer to a horn, the closing stone and the breaks: long, dark and low, from no wall in particular. */
export const echo = {
  seconds: 4.4,
  /** It takes a moment to come back, and gathers over a longer one. */
  after: 0.13,
  gathers: 0.3,
  /** Seconds to −60 dB of what lies under `split` Hz, and above it. */
  low: 6.2,
  high: 2.7,
  /** Nothing under this comes back: it would only be mud. */
  from: 105,
  split: 620,
  tone: 2300,
  /** Banks of fog and swell give back a little more here and there: [seconds, seconds wide, share more]. */
  banks: [
    [0.62, 0.12, 0.7],
    [1.35, 0.22, 0.55],
    [2.3, 0.35, 0.5],
  ],
} as const;

export const master = {
  /** Seconds to ease everything on and off. */
  on: 0.8,
  off: 0.5,
  /** Seconds in which what still rings dies when the page jumps elsewhere. */
  hush: 0.3,
  limiter: { threshold: -6, knee: 5, ratio: 14, attack: 0.004, release: 0.22 },
  /** Straight up to the first, never over the second. */
  clip: { from: 0.8, to: 0.965 },
} as const;
