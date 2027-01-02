import { chapterIds, tide as tideAt, timeOfDay as timeOfDayAt } from "@/lib/beats";
import { shipCourse, type ShipAttitude } from "@/lib/lighthouse/ship";
import { rgbOf, type Rgb } from "@/lib/palette";
import type { TierName } from "@/types/quality";

/**
 * The one mutable object that connects the DOM and the scene. GSAP and DOM controls write it, the scene
 * reads it every frame and writes screen positions of 3D points back into anchors. Never React state.
 */

export type ScreenAnchor = {
  /** CSS pixels from the viewport's top left. */
  x: number;
  y: number;
  /** In front of the camera and inside the frame. */
  visible: boolean;
};

/** A text column's vertical extent on screen, CSS pixels from the viewport's top, and how far it counts, 0 to 1 (lib/beats.ts textShareAt). */
export type TextSpan = { top: number; bottom: number; share: number };

/** Landfall's question: unanswered, answered, or left behind once the story has turned the ship itself. */
export type LandfallAnswer = "none" | "right" | "wrong" | "skipped";

export type MotionVariant = "full" | "still";

export type Store = {
  scroll: {
    /** Scroll offset in CSS pixels and its maximum. */
    y: number;
    max: number;
    /** Pixels per second, signed. */
    velocity: number;
  };
  story: {
    /** 0 to chapterCount: chapter index plus the fraction of the chapter (lib/beats.ts). */
    position: number;
    chapter: number;
    fraction: number;
    /** Story units per second, signed. */
    velocity: number;
  };
  /** The scene's horizon as a row of the screen in CSS pixels, which may lie outside it (scene/Director.tsx). */
  horizon: number;
  pointer: {
    /** CSS pixels. */
    x: number;
    y: number;
    /** -1 to 1 across the viewport, y up. */
    nx: number;
    ny: number;
    inside: boolean;
    /** Whether the reef stands behind it, while that matters for its colour (scene/Director.tsx). */
    overReef: boolean;
  };
  viewport: {
    width: number;
    height: number;
    dpr: number;
    /** width / height at or above layout.wideAspect. */
    wide: boolean;
  };
  tier: TierName;
  /** Set by ?tier=: the tier is never lowered. */
  tierForced: boolean;
  /** Hours (lib/beats.ts timeOfDay). */
  timeOfDay: number;
  /** 0 at low water, 1 at high water. */
  tide: number;
  page: {
    /** 0 sea-fog to 1 night-water (OKLab mix). */
    mix: number;
    /** The text pair is lamp on the page (the night: variant). */
    night: boolean;
    /** The page colour, sRGB 0–1; the scene clears to it. */
    colour: Rgb;
  };
  /** Screen positions of 3D points, keyed by anchor id, written by the scene. */
  anchors: Map<string, ScreenAnchor>;
  /**
   * The text columns that stand on screen now, or are about to or have just stood, the first `count` of `spans`, written on
   * gsap.ticker (lib/textColumns.ts writeTextSpans); the scene keeps the sunset glow solved only near them.
   */
  text: { count: number; spans: TextSpan[] };
  interaction: {
    /** Lower the stone: how far the visitor has lowered it, 0 hanging, 1 set (lib/build.ts closingProgress). */
    stone: number;
    stoneTouched: boolean;
    /** Scene clock time (seconds) at which the closing stone was last set in view; NaN while it hangs or when it was set unseen. */
    stoneSetAt: number;
    /** Wind the clockwork: 0 to 100. */
    crank: number;
    crankTouched: boolean;
    landfall: LandfallAnswer;
    /** The turn the right answer gives the ship, running evenly from 0 to 1 (lib/build.ts shipTurnAt eases it). */
    shipTurn: number;
    /** Seconds since the ship started to make way after that turn (lib/build.ts shipAheadAt); 0 while she lies still. */
    shipUnderWay: number;
  };
  /**
   * The lens's turn on the scene clock (lib/light.ts advanceLens, called by the Director every frame): its angle from
   * rest in radians, clockwise seen from above, within one turn, and the clock time it was advanced to; and the eye's
   * bearing from the tower (a plan angle), for the header's flare to see the beams pass (components/HeaderFlare.tsx).
   */
  lens: { angle: number; time: number; bearing: number };
  /**
   * The moment the winding last turned full, in gsap.ticker's seconds (components/HeaderFlare.tsx): from it the light keeps
   * its rhythm wherever no live scene turns the lens, the header's flare and the drawn light of Landfall in step.
   */
  woundAt: number;
  /**
   * The lamp's flame on the scene clock (scene/lantern/lampLight.ts advanceLamp, called by the Director every frame):
   * its level, 0 dark to 1 lit full; whether the winding stands at or above a third; the clock time the flame started
   * catching or dying (NaN before the first frame, which takes the end state at once); and its level then.
   */
  lamp: { level: number; lit: boolean; since: number; from: number };
  /**
   * The climax's flash on the scene clock (scene/lantern/flash.ts advanceFlash, called by the Director every frame): its
   * level, 0 to 1; whether the winding was full at the last frame (null before the first, which shows no flash); and
   * the clock time the winding reached full in view (NaN when it has not, or reached it unseen).
   */
  flash: { level: number; full: boolean | null; since: number };
  /**
   * Landfall's ship (scene/ship/ride.ts, called by the Director every frame): how far she has turned toward safe water,
   * 0 to 1, by the visitor or the story, and how she lies on the swell (lib/lighthouse/ship.ts), level with reduced motion.
   */
  ship: ShipAttitude & { turn: number };
  /**
   * The storm's waves (scene/storm/waves.ts advanceStormWaves, called by the Director every frame): the seconds their time
   * is shifted by so that a great one breaks as the visitor arrives, and whether that is set.
   */
  storm: { shift: number; set: boolean };
  sound: {
    enabled: boolean;
  };
  /**
   * A jump to another place of the story (lib/jump.ts). `count` goes up with each, in the same go as the story's position,
   * so whatever lives on the clock takes its end state at once instead of playing (nothing between was seen); `drawn` is the
   * last one the scene has drawn. `fog` is how far the fog has closed, 0 to 1, and `tone` its colour, the page's mix
   * (lib/pageTone.ts), which goes over to the new place's under it.
   */
  jump: { count: number; drawn: number; fog: number; tone: number };
  /**
   * The page's opening (components/Preloader.tsx): whether the chapters' texts may stand yet, and how far the first frame
   * has come out of the preloader's fog, 0 to 1 (scene/direction.ts openingFog); 1 when it opens without that.
   */
  opening: { texts: boolean; cleared: number };
  motion: MotionVariant;
  clock: {
    /** Scene time in seconds; frozen when ?clock= is set. */
    time: number;
    frozen: boolean;
  };
};

export const store: Store = {
  scroll: { y: 0, max: 0, velocity: 0 },
  story: { position: 0, chapter: 0, fraction: 0, velocity: 0 },
  horizon: 0,
  pointer: { x: 0, y: 0, nx: 0, ny: 0, inside: false, overReef: false },
  viewport: { width: 1, height: 1, dpr: 1, wide: true },
  tier: "high",
  tierForced: false,
  timeOfDay: timeOfDayAt(0),
  tide: tideAt(0),
  page: { mix: 0, night: false, colour: rgbOf("seaFog") },
  anchors: new Map(),
  text: { count: 0, spans: chapterIds.map(() => ({ top: 0, bottom: 0, share: 0 })) },
  interaction: { stone: 0, stoneTouched: false, stoneSetAt: Number.NaN, crank: 0, crankTouched: false, landfall: "none", shipTurn: 0, shipUnderWay: 0 },
  lens: { angle: 0, time: 0, bearing: 0 },
  woundAt: 0,
  lamp: { level: 0, lit: false, since: Number.NaN, from: 0 },
  flash: { level: 0, full: null, since: Number.NaN },
  ship: { turn: 0, ahead: 0, heading: shipCourse.heading, heave: 0, pitch: 0, roll: 0 },
  storm: { shift: 0, set: false },
  sound: { enabled: false },
  jump: { count: 0, drawn: 0, fog: 0, tone: 0 },
  opening: { texts: false, cleared: 1 },
  motion: "full",
  clock: { time: 0, frozen: false },
};
