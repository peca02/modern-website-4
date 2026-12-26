import { at, tide } from "@/lib/beats";
import { clockworkStages } from "@/lib/build";
import { lamp, lantern, lens, lensSections } from "@/lib/lighthouse/lantern";
import { shipEye, shipStation } from "@/lib/lighthouse/ship";
import { highWater, tideHeight } from "@/lib/lighthouse/tide";
import { focalPlane } from "@/lib/lighthouse/tower";
import type { Store } from "@/lib/store";
import { clamp01, smoothstep } from "@/lib/track";

/**
 * The light's rhythm (docs/ART_DIRECTION.md, Signature moments 5): the lens's turn, which the scene shows and which the
 * beams, the climax and the header's flare read. The lens starts turning when the clockwork is wound two thirds
 * (lib/build.ts clockworkStages) and its speed rises with the winding to one turn in lens.turn seconds at full, where
 * the rhythm is Fl(3) 15s: the three panels' beams pass a bearing 2.5 s apart, then leave it 10 s dark. Its angle is
 * the clockwork's work over time, so it is integrated on the scene clock (store.clock.time, frozen with ?clock=), not a
 * function of the story position: the story only resets it to 0, the central panel facing the cut, whenever it goes
 * back above First light, where the clockwork is run down, once the lamp has died away there, so no lit panel jumps
 * (PROMPT.md §13.4 keeps scroll-bound values free of history; this one is bound to the clock).
 */

const firstLight = at("first-light", 0);
const fullTurn = 2 * Math.PI;

/** Radians a second at full: once round in lens.turn seconds. */
export const lensFullSpeed = fullTurn / lens.turn;

/** The panels' axes as plan angles with the lens at rest (lib/lighthouse/lantern.ts lensSections). */
const panelCentres = lensSections.filter((section) => section.kind === "panel").map((section) => section.centre);

/** The lens's speed at a winding (0 to 100): none below two thirds, then rising evenly to full speed at 100. */
export function lensSpeed(wound: number): number {
  return lensFullSpeed * clamp01((wound - clockworkStages.lens) / (100 - clockworkStages.lens));
}

/** The lens's turn: its angle from rest in radians, clockwise seen from above (plan angles grow), within one turn. */
export type LensTurn = Store["lens"];

/**
 * Advances the turn to the scene clock's time at the clockwork's winding: by the speed at that winding over the time
 * since the last call (none if the clock stood or went back). Above First light, where the clockwork is run down, it
 * stands while the lamp's flame (its level, 0 to 1) still shows and is 0 once it is dark.
 */
export function advanceLens(turn: LensTurn, time: number, position: number, wound: number, flame: number): LensTurn {
  const elapsed = Math.max(0, time - turn.time);
  turn.time = time;
  if (position < firstLight) {
    if (flame <= 0) turn.angle = 0;
    return turn;
  }
  const angle = turn.angle + lensSpeed(wound) * elapsed;
  turn.angle = angle - fullTurn * Math.floor(angle / fullTurn);
  return turn;
}

/** An angle wrapped into (−π, π]. */
function wrapHalfTurn(angle: number): number {
  return angle - fullTurn * Math.ceil((angle - Math.PI) / fullTurn);
}

/**
 * Turns the lens at once so that, of its panels, the one whose axis lies nearest to `bearing` (a plan angle) points
 * along it: at the climax (docs/ART_DIRECTION.md, Signature moments 5), under the flash's instant attack, toward the
 * camera, so the flash is that panel's beam crossing it and the rhythm runs on from there. The turn is at most 30°
 * while the camera stands in front of the panels and up to 120° while their back faces it, hidden by the white.
 */
export function facePanel(turn: LensTurn, bearing: number): LensTurn {
  let nearest = Number.POSITIVE_INFINITY;
  let angle = turn.angle;
  for (const centre of panelCentres) {
    const delta = wrapHalfTurn(bearing - (centre + turn.angle));
    if (Math.abs(delta) < nearest) {
      nearest = Math.abs(delta);
      angle = turn.angle + delta;
    }
  }
  turn.angle = angle - fullTurn * Math.floor(angle / fullTurn);
  return turn;
}

/** The bearing the group's first beam leaves along with the lens at rest: seen from there, a group starts at angle 0. */
export const groupBearing = Math.max(...panelCentres);

/** Seconds since a beam's axis last passed an eye on this bearing (a plan angle), with the lens turned by angle at full speed. */
export function sinceBeam(angle: number, bearing: number): number {
  let nearest = fullTurn;
  for (const centre of panelCentres) {
    const past = centre + angle - bearing;
    nearest = Math.min(nearest, past - fullTurn * Math.floor(past / fullTurn));
  }
  return nearest / lensFullSpeed;
}

/**
 * How far the light has come, as a chart would write it (docs/ART_DIRECTION.md, Visual signature): unlit; a fixed light
 * once the lamp burns (a third of the winding, lib/build.ts clockworkStages); flashing once the lens turns (two
 * thirds); and its full characteristic once the winding is full and the rhythm locks (the climax).
 */
export type LightStage = "unlit" | "fixed" | "flashing" | "full";

export function lightStage(wound: number): LightStage {
  if (wound >= 100) return "full";
  if (wound >= clockworkStages.lens) return "flashing";
  if (wound >= clockworkStages.lamp) return "fixed";
  return "unlit";
}

/**
 * The light's characteristic from the model, Fl(3) W 15s 42m 24M: three flashes a group (the panels), the period (a
 * turn), the elevation of the focal plane above high water in metres and the nominal range in nautical miles.
 */
export const notation = {
  group: lens.panels,
  period: lens.turn,
  elevation: focalPlane - highWater,
  range: lens.nominalRange,
} as const;

/** Plan angles of the three panels' axes with the lens turned by angle (the beams leave along them), written into out. */
export function panelAxes(angle: number, out: number[] = []): number[] {
  panelCentres.forEach((centre, k) => {
    out[k] = centre + angle;
  });
  out.length = panelCentres.length;
  return out;
}

/**
 * The three beams (docs/ART_DIRECTION.md, Beams), each leaving the lens level along its panel's axis from the focus.
 * A panel images the flame at infinity, so its beam spreads by the flame seen from the focal length (about 5.6°
 * across) and starts as wide as the panel's aperture: a cone whose apex lies behind the focus, where the panel's
 * half-width meets that spread. Its light first meets the haze outside the lantern's glazing (at its corners, so
 * nowhere inside it) and is drawn out to its reach, where the haze has long put it out.
 */
export const beam = {
  /** Half the angle the beam spreads, radians. */
  spread: Math.atan(lamp.flame.radius / lens.focalLength),
  /** Its radius where it leaves the lens: half a panel's width at the focal length, metres. */
  aperture: lens.focalLength * Math.tan(lens.panelWidth / 2),
  /** From the focus along its axis: where the haze starts (the glazing's corners) and how far it is drawn, metres. */
  start: lantern.glazing / Math.cos(Math.PI / lantern.sides),
  reach: 3000,
} as const;

/** How far behind the focus the beam's cone has its apex, metres. */
export const beamApex = beam.aperture / Math.tan(beam.spread);

/**
 * What a light shows to a ship as its beam's axis stands `off` radians from her: whole near the axis, gone at the
 * beam's edge, and before and after it, a few degrees wide, a faint loom of the light in the haze.
 */
const flashSeen = { whole: 0.026, loom: 0.14, loomLevel: 0.07 } as const;

function beamSeen(off: number): number {
  const away = Math.abs(off);
  const loom = 1 - clamp01(away / flashSeen.loom);
  return Math.max(1 - smoothstep(flashSeen.whole, beam.spread, away), flashSeen.loomLevel * loom * loom);
}

/**
 * Holdfast's light as an eye on this bearing from the tower (a plan angle) sees it, 0 to 1, with the lens turned by
 * angle: from the panel nearest to facing it.
 */
function holdfastSeen(angle: number, bearing: number): number {
  let nearest = Math.PI;
  for (const centre of panelCentres) nearest = Math.min(nearest, Math.abs(wrapHalfTurn(bearing - (centre + angle))));
  return beamSeen(nearest);
}

/** A flashing light of another station: `group` flashes `spacing` seconds apart every `period` seconds, the first at 0. */
function groupSeen(time: number, group: number, spacing: number, period: number): number {
  let level = 0;
  for (let k = 0; k < group; k += 1) {
    const since = time - k * spacing;
    level = Math.max(level, beamSeen(lensFullSpeed * (since - period * Math.round(since / period))));
  }
  return level;
}

/** An occulting light: steady, and dark for `dark` seconds in the middle of every `period`, over short ramps. */
const occultingRamp = 0.12;

function occultingSeen(time: number, dark: number, period: number): number {
  const phase = time - period * Math.floor(time / period);
  return smoothstep((dark - occultingRamp) / 2, (dark + occultingRamp) / 2, Math.abs(phase - period / 2));
}

const other = { group: 2, spacing: 2.5, groupPeriod: 10, dark: 2, occultingPeriod: 8 } as const;

/** A light's character: steady but dark for `dark` seconds, or `group` flashes, in every `period` seconds. */
export type Character =
  | { readonly kind: "occulting"; readonly dark: number; readonly period: number }
  | { readonly kind: "flashing"; readonly group: number; readonly period: number };

const characters = {
  occulting: { kind: "occulting", dark: other.dark, period: other.occultingPeriod },
  group: { kind: "flashing", group: other.group, period: other.groupPeriod },
  holdfast: { kind: "flashing", group: lens.panels, period: lens.turn },
} as const satisfies Record<string, Character>;

export type SeaLight = {
  readonly character: Character;
  /** As a chart writes its rhythm. */
  readonly rhythm: string;
  readonly position: readonly [x: number, y: number, z: number];
  /**
   * What an eye on this bearing from the tower (a plan angle) sees of it, 0 to 1, at a scene clock time and a turn of
   * Holdfast's lens; from the ship all three show at rest. The other two keep one rhythm for every eye.
   */
  readonly seen: (time: number, lensAngle: number, bearing: number) => number;
};

/** The visitor's height at sea in Landfall, for the two other lights to stand as high over the horizon as Holdfast. */
const eyeAtSea = tideHeight(tide(at("landfall", 0.5))) + shipEye.y;

/** A light `left` radians left of Holdfast from the ship, at this distance, as high over the horizon as Holdfast. */
function besideHoldfast(left: number, distance: number): SeaLight["position"] {
  const bearing = shipStation.toTower - left;
  const rise = (lamp.focus[1] - eyeAtSea) / shipStation.distance;
  return [shipStation.x + Math.sin(bearing) * distance, eyeAtSea + rise * distance, shipStation.z - Math.cos(bearing) * distance];
}

const apart = (9.5 * Math.PI) / 180;

/**
 * The three lights on Landfall's horizon (docs/ART_DIRECTION.md, Signature moments 6), from left to right as the ship
 * first sees them: an occulting light, a group of two flashes, and Holdfast, whose flashes are the lens's turn. They
 * look alike; only the rhythm tells them apart (scripts/check-lights.mjs). The two others lie so far off that on every
 * screen shape both stand out of the frame, on its right, when the way out starts and come in over its edge.
 */
export const seaLights: readonly SeaLight[] = [
  {
    character: characters.occulting,
    rhythm: `Oc ${characters.occulting.period}s`,
    position: besideHoldfast(2 * apart, 10000),
    seen: (time) => occultingSeen(time, other.dark, other.occultingPeriod),
  },
  {
    character: characters.group,
    rhythm: `Fl(${characters.group.group}) ${characters.group.period}s`,
    position: besideHoldfast(apart, 6500),
    seen: (time) => groupSeen(time, other.group, other.spacing, other.groupPeriod),
  },
  {
    character: characters.holdfast,
    rhythm: `Fl(${characters.holdfast.group}) ${characters.holdfast.period}s`,
    position: [lamp.focus[0], lamp.focus[1], lamp.focus[2]],
    seen: (_, lensAngle, bearing) => holdfastSeen(lensAngle, bearing),
  },
];

/** Holdfast's place among them: the right answer to Landfall's question. */
export const holdfastLight = seaLights.length - 1;
