import { seaState, tide } from "@/lib/beats";
import { reefHeight } from "@/lib/lighthouse/reef";
import { seaOffsetsAlong, waves } from "@/lib/lighthouse/sea";
import type { ShipAttitude } from "@/lib/lighthouse/ship";
import { tideHeight } from "@/lib/lighthouse/tide";
import type { Rgb } from "@/lib/palette";
import { lerp, smoothstep } from "@/lib/track";
import { createPose, poseAt, type Pose } from "@/scene/direction";

/**
 * The first frame's sea and rock drawn in lines, for the preloader (docs/ART_DIRECTION.md, Site-wide elements): rows
 * across the view on the still sea, from the horizon to the visitor, each point moved by the model's own waves and lifted
 * over the model's own reef, seen through the scene's own camera, so the scene can take them over where they lie. Each row
 * comes whole, as it will stand. Drawn on a 2D canvas, without three.
 */

/** How many lines come one after another; the last brings those below the frame with it. */
export const lineSteps = 64;

const look = {
  /**
   * Rows from the horizon to the frame's foot, and how much closer together they lie toward the horizon; and those that
   * go on below it, since a crest right before the visitor lifts the last ones into the frame.
   */
  rows: lineSteps,
  below: 8,
  spread: { even: 0.42, power: 2.3 },
  /** Below the horizon the first row lies, and below the frame the last; from point to point; CSS pixels. */
  first: 5,
  last: 50,
  step: 9,
  /** How far a row runs out beyond each side of the frame, as a share of its width. */
  beyond: 0.08,
  /** How much higher than the real ones the waves stand while the drawing stands still, and once it is alive. */
  height: { drawn: 1.35, alive: 2.4 },
  /** The newest line stands out until the next one comes: this much darker, and thicker in CSS pixels. */
  fresh: 0.5,
  /** Metres from the tower's axis beyond which there is only the sea, as in the scene, which reads the model's reef no farther. */
  rockReach: 80,
  alpha: { far: 0.2, near: 0.82, power: 0.6 },
  width: { far: 0.8, near: 1.3 },
  /** As the scene takes over, the waves sink to their own height over this share of the time, and each row goes over that. */
  sinks: 0.5,
  goes: 0.45,
} as const;

/** The rings round the pointer: how far they reach across and up and how high they stand, in CSS pixels, how they run out, and how round their middle is. */
const ripple = { across: 90, up: 60, height: 16, rings: 4, speed: 5, phase: 1.6, reach: 6, round: 0.06 } as const;

/** A wave that would move a row by less than this, in CSS pixels, is left out of it. */
const leastPixels = 0.2;

export type LinesFrame = {
  /** The story position whose camera, tide and sea state the lines take. */
  position: number;
  /** The scene clock's seconds. */
  time: number;
  /** How many of the lines have come, up to lineSteps. */
  come: number;
  /** From the still drawing, 0, to the living sea, 1. */
  alive: number;
  /** How far the scene has taken over, 0 to 1. */
  leave: number;
  /** How many of the model's waves the scene sums. */
  waveCount: number;
  pointer: { x: number; y: number; level: number };
  /** Where the lines thin out round a text, in CSS pixels, and how much, 0 to 1. */
  clear: { x: number; y: number; width: number; height: number; level: number } | null;
  ink: Rgb;
  ship: ShipAttitude;
};

type Row = {
  /** 0 at the horizon, 1 nearest to the visitor. */
  near: number;
  /** Its first point on the still sea, the step to the next one, and how many there are. */
  line: { x: number; z: number; stepX: number; stepZ: number; points: number };
  /** The rock's height at each point, read from the model when the row first comes. */
  rock: Float32Array | null;
};

/** The camera as numbers: its three directions, its focal length in CSS pixels, and where the view's centre lands on screen. */
type View = {
  forward: readonly [number, number, number];
  right: readonly [number, number, number];
  up: readonly [number, number, number];
  focal: number;
  centreX: number;
  centreY: number;
};

function viewOf({ eye, target, fov, shiftX, shiftY }: Pose, width: number, height: number): View {
  const x = target.x - eye.x;
  const y = target.y - eye.y;
  const z = target.z - eye.z;
  const length = Math.hypot(x, y, z);
  const flat = Math.hypot(x, z);
  const forward = [x / length, y / length, z / length] as const;
  const right = [-z / flat, 0, x / flat] as const;
  const up = [-right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1]] as const;
  return {
    forward,
    right,
    up,
    focal: height / 2 / Math.tan((fov * Math.PI) / 360),
    centreX: (0.5 + shiftX) * width,
    centreY: (0.5 - shiftY) * height,
  };
}

/** Lays the rows out for a screen, at the story's start: each straight across the view, on the still sea of its first tide. */
function layRows(width: number, height: number, ship: ShipAttitude): Row[] {
  const pose = poseAt(0, width / height, createPose(), 0, ship);
  const { forward, right, focal, centreX, centreY } = viewOf(pose, width, height);
  const down = Math.asin(-forward[1]);
  const flat = Math.hypot(forward[0], forward[2]);
  const horizon = centreY - Math.tan(down) * focal;
  const from = horizon + look.first;
  const reach = height + look.last - from;
  const above = pose.eye.y - tideHeight(tide(0));
  const count = Math.ceil((width * (1 + 2 * look.beyond)) / look.step);
  return Array.from({ length: look.rows + look.below }, (_, i) => {
    const near = i / (look.rows - 1);
    const y = from + reach * (look.spread.even * near + (1 - look.spread.even) * near ** look.spread.power);
    const distance = above / Math.tan(down + Math.atan((y - centreY) / focal));
    // Metres across the view per CSS pixel at this distance.
    const scale = (distance * flat + above * -forward[1]) / focal;
    const across = (-look.beyond * width - centreX) * scale;
    const step = ((1 + 2 * look.beyond) * width * scale) / count;
    const line = {
      x: pose.eye.x + (forward[0] / flat) * distance + right[0] * across,
      z: pose.eye.z + (forward[2] / flat) * distance + right[2] * across,
      stepX: right[0] * step,
      stepZ: right[2] * step,
      points: count + 1,
    };
    return { near: Math.min(near, 1), line, rock: null };
  });
}

function rockAlong({ x, z, stepX, stepZ, points }: Row["line"]): Float32Array {
  return Float32Array.from({ length: points }, (_, j) => {
    const atX = x + j * stepX;
    const atZ = z + j * stepZ;
    return Math.hypot(atX, atZ) < look.rockReach ? reefHeight(atX, atZ) : -Infinity;
  });
}

/** Takes the lines away round a text, without an edge. */
function thinOut(context: CanvasRenderingContext2D, { x, y, width, height, level }: NonNullable<LinesFrame["clear"]>): void {
  const stops = 10;
  context.save();
  context.globalCompositeOperation = "destination-out";
  context.translate(x + width / 2, y + height / 2);
  context.scale(width * 0.78, height * 1.15);
  const hole = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (let i = 0; i <= stops; i += 1) hole.addColorStop(i / stops, `rgba(0, 0, 0, ${0.94 * level * (1 - smoothstep(0.45, 1, i / stops))})`);
  context.fillStyle = hole;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

export type SeaLines = {
  /** Lays the lines out anew for a screen in CSS pixels. */
  resize: (width: number, height: number) => void;
  draw: (context: CanvasRenderingContext2D, frame: LinesFrame) => void;
};

export function createSeaLines(ship: ShipAttitude): SeaLines {
  let width = 1;
  let height = 1;
  let rows: Row[] = [];
  const pose = createPose();
  let moved = new Float32Array(0);

  return {
    resize(nextWidth, nextHeight) {
      if (nextWidth === width && nextHeight === height) return;
      width = nextWidth;
      height = nextHeight;
      rows = layRows(width, height, ship);
      moved = new Float32Array((rows[0]?.line.points ?? 0) * 3);
    },
    draw(context, { position, time, come, alive, leave, waveCount, pointer, clear, ink, ship: attitude }) {
      context.clearRect(0, 0, width, height);
      const { eye } = poseAt(position, width / height, pose, 0, attitude);
      const { forward, right, up, focal, centreX, centreY } = viewOf(pose, width, height);
      const [red, green, blue] = ink.map((channel) => Math.round(channel * 255));
      const colour = (alpha: number) => `rgba(${red}, ${green}, ${blue}, ${alpha})`;
      const level = tideHeight(tide(position));
      const amplitude = seaState(position);
      const raised = lerp(lerp(look.height.drawn, look.height.alive, alive), 1, smoothstep(0, look.sinks, leave));
      const drawn = come >= lineSteps ? rows.length : come;

      for (const [index, row] of rows.slice(0, drawn).entries()) {
        const { near, line } = row;
        const nearest = 1 - near * (1 - look.goes);
        const gone = smoothstep(nearest - look.goes, nearest, leave);
        if (gone >= 1) continue;
        row.rock ??= rockAlong(line);

        // The depth of the row's first point stands for the row's: its waves too small to see there are left out.
        const depthOf = (x: number, y: number, z: number) => (x - eye.x) * forward[0] + (y - eye.y) * forward[1] + (z - eye.z) * forward[2];
        const pixels = focal / Math.max(depthOf(line.x, level, line.z), 1);
        let seen = 0;
        while (seen < waveCount && (waves[seen]?.amplitude ?? 0) * amplitude * raised * pixels >= leastPixels) seen += 1;
        seaOffsetsAlong(line, time, seen, amplitude, moved);

        context.beginPath();
        for (let j = 0; j < line.points; j += 1) {
          const x = line.x + j * line.stepX;
          const z = line.z + j * line.stepZ;
          let atX = x + (moved[j * 3] ?? 0);
          let atY = level + (moved[j * 3 + 1] ?? 0) * raised;
          let atZ = z + (moved[j * 3 + 2] ?? 0);
          const stone = row.rock[j] ?? -Infinity;
          if (stone > atY) {
            atX = x;
            atY = stone;
            atZ = z;
          }
          const dx = atX - eye.x;
          const dy = atY - eye.y;
          const dz = atZ - eye.z;
          const depth = depthOf(atX, atY, atZ);
          if (depth < 1) continue;
          const screenX = centreX + ((dx * right[0] + dz * right[2]) / depth) * focal;
          let screenY = centreY - ((dx * up[0] + dy * up[1] + dz * up[2]) / depth) * focal;
          if (pointer.level > 0) {
            const a = (screenX - pointer.x) / ripple.across;
            const b = (screenY - pointer.y) / ripple.up;
            const q = a * a + b * b;
            if (q < ripple.reach) {
              screenY -= pointer.level * ripple.height * Math.exp(-q) * Math.sin(Math.sqrt(q + ripple.round) * ripple.rings - time * ripple.speed + ripple.phase);
            }
          }
          if (j === 0) context.moveTo(screenX, screenY);
          else context.lineTo(screenX, screenY);
        }

        // Every row fades out toward its ends, far from the rock.
        const reach = width * 1.05;
        const fresh = index === come - 1 && come < lineSteps ? look.fresh : 0;
        const alpha = Math.min(lerp(look.alpha.far, look.alpha.near, near ** look.alpha.power) + fresh, 1) * (1 - gone);
        const stroke = context.createLinearGradient(centreX - reach, 0, centreX + reach, 0);
        stroke.addColorStop(0, colour(0));
        stroke.addColorStop(0.16, colour(alpha));
        stroke.addColorStop(0.84, colour(alpha));
        stroke.addColorStop(1, colour(0));
        context.strokeStyle = stroke;
        context.lineWidth = lerp(look.width.far, look.width.near, near) + fresh;
        context.stroke();
      }
      if (clear && clear.level > 0) thinOut(context, clear);
    },
  };
}
