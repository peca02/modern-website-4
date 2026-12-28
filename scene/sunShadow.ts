import { Vector2, Vector3, type Camera, type DirectionalLight, type IUniform } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { bed, bore, solidTop, towerProfileGlsl } from "@/lib/lighthouse/tower";
import type { Tier } from "@/lib/quality";
import { reefCorners } from "@/scene/reef/reefMesh";
import { lanternExtent } from "@/scene/lantern/lanternGeometry";
import { sectionClosedGlsl } from "@/scene/section";
import { craneTop } from "@/scene/tower/crane";

/**
 * The shadow of the one light, the sun's and from the climb's end the moon's (docs/ART_DIRECTION.md, Light; uSunDirection
 * in scene/sky/atmosphere.ts): one shadow map on the two highest tiers, fitted every frame to the part of the scene the
 * camera can see. On the lower tiers the map is never drawn and the materials shade instead:
 * the tower's own shadow from the model's profile (contactGlsl). The programs are the same on every tier, so a tier
 * lowered while the page runs compiles nothing.
 */

export const sunShadowUniforms = {
  /** 1 where the tier has no shadow map and the materials shade the tower's shadow themselves. */
  uContactShade: { value: 0 },
  /** Bottom and top of the tower's complete courses (lib/build.ts readingsAt). */
  uTowerSpan: { value: new Vector2(bed.floor, bed.floor) },
} satisfies Record<string, IUniform>;

/**
 * towerSunlight(p): the share of the sun's direct light that reaches p past the tower: the ray toward the sun crosses
 * the solid of revolution of the complete courses, hollow above the solid base, its edges blurred by the sun's disc
 * with the distance; only where it stands behind the section plane while the section is open, and the whole tower
 * as the cut-away half fades in at the end of Rooms (uSectionClosed). Needs skyGlsl (uSunDirection) before it, and the
 * section's uniforms in the material. It also gives the shaft's bore and floor to the shaders that light the inside
 * (scene/tower/shaftLight.ts).
 */
export const contactGlsl = /* glsl */ `
${towerProfileGlsl}
${sectionClosedGlsl}
const float towerBore = ${float(bore)};
const float towerSolidTop = ${float(solidTop)};
uniform vec3 uSection;
uniform float uContactShade;
uniform vec2 uTowerSpan;

// How much of the sun the stretch [a, b] of the ray from p toward it takes away where it lies in stone between the
// courses' bottom and top.
float towerBlock(vec3 p, vec3 sun, float a, float b, float level, float spread) {
  float under = smoothstep(-spread, spread, uTowerSpan.y - (p.y + a * sun.y));
  float over = smoothstep(-spread, spread, p.y + b * sun.y - uTowerSpan.x);
  float through = smoothstep(0.0, spread, (b - a) * level);
  return under * over * through;
}

// What the tower's stone takes away along [enter, leave] of the ray: above the solid base the ray crosses the bore
// without meeting stone, so the stone it meets comes in two stretches.
float towerBlocked(vec3 p, vec3 sun, float enter, float leave, float closest, float miss, float level, float spread) {
  float boreChord = sqrt(max(towerBore * towerBore - miss * miss, 0.0)) / level;
  float boreFrom = max(closest - boreChord, (towerSolidTop - p.y) / sun.y);
  float boreTo = closest + boreChord;
  if (boreTo <= boreFrom) return towerBlock(p, sun, enter, leave, level, spread);
  float before = towerBlock(p, sun, enter, min(leave, boreFrom), level, spread);
  float after = towerBlock(p, sun, max(enter, boreTo), leave, level, spread);
  return 1.0 - (1.0 - before) * (1.0 - after);
}

float towerSunlight(vec3 p) {
  vec3 sun = uSunDirection;
  float level2 = dot(sun.xz, sun.xz);
  if (uContactShade <= 0.0 || sun.y <= 0.0 || level2 < 1e-6 || uTowerSpan.y <= uTowerSpan.x) return 1.0;
  float level = sqrt(level2);
  float closest = -dot(p.xz, sun.xz) / level2;
  float miss = length(p.xz + closest * sun.xz);
  float radius = towerRadius(clamp(p.y + closest * sun.y, uTowerSpan.x, uTowerSpan.y));
  float chord = sqrt(max(radius * radius - miss * miss, 0.0)) / level;
  float enter = max(closest - chord, 0.0);
  float leave = closest + chord;
  float spread = 0.03 + 0.0047 * max(closest, 0.0);
  float across = smoothstep(-spread, spread, radius - miss);
  float whole = uSectionClosed > 0.0 ? towerBlocked(p, sun, enter, leave, closest, miss, level, spread) : 0.0;
  float kept = 0.0;
  if (uSectionClosed < 1.0) {
    // Only the kept half stands, where the plan position along the section's normal stays within its offset.
    float facing = dot(uSection.xy, sun.xz);
    float side = uSection.z - dot(uSection.xy, p.xz);
    bool missed = false;
    if (abs(facing) < 1e-5) {
      missed = side < 0.0;
    } else if (facing > 0.0) {
      leave = min(leave, side / facing);
    } else {
      enter = max(enter, side / facing);
    }
    if (!missed) kept = towerBlocked(p, sun, enter, leave, closest, miss, level, spread);
  }
  return 1.0 - across * mix(kept, whole, uSectionClosed);
}
`;

/** The light stands this far from the origin toward the sun; only its direction lights the scene. */
const lightDistance = 200;
/** The light casts shadows while it stands this high (the sine of its elevation) and shines. */
const sunUpFrom = 0.02;
/** No receiver shows below this height: the sea covers everything under low water (0.4 m above datum). */
const receiverFloor = -1;
/** The fitted extent is rounded up to steps of an eighth of an octave and its edges to whole texels, so it holds still. */
const extentSteps = 8;
/** Over how many texels the shadow's edge is filtered, and how far a receiver is pushed out along its normal. */
const filterTexels = 1.5;
const normalBiasTexels = 1.5;
/** Depth bias in metres toward the light. */
const depthBias = 0.01;

const worldBox = Array.from({ length: 8 }, () => new Vector3());
const view = Array.from({ length: 5 }, () => new Vector3());
const forward = new Vector3();
const ray = new Vector3();
const corners = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

type Bounds = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
const boxBounds: Bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
const viewBounds: Bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };

function boundsOf(points: readonly Vector3[], out: Bounds): Bounds {
  out.minX = out.minY = out.minZ = Infinity;
  out.maxX = out.maxY = out.maxZ = -Infinity;
  for (const p of points) {
    out.minX = Math.min(out.minX, p.x);
    out.maxX = Math.max(out.maxX, p.x);
    out.minY = Math.min(out.minY, p.y);
    out.maxY = Math.max(out.maxY, p.y);
    out.minZ = Math.min(out.minZ, p.z);
    out.maxZ = Math.max(out.maxZ, p.z);
  }
  return out;
}

/** An extent of the shadow camera rounded up to its step, with the texel it gives. */
function stepped(extent: number, mapSize: number): { size: number; texel: number } {
  const size = 2 ** (Math.ceil(Math.log2(Math.max(extent * (1 + 2 / mapSize), 1)) * extentSteps) / extentSteps);
  return { size, texel: size / mapSize };
}

/**
 * Fits the light's shadow camera to what can receive a visible shadow: everything between the reef's floor and the
 * crane's top (or the top of the tower once its top is being built) over the reef, as far as the camera's view reaches across it. Whatever casts onto that lies inside the
 * same box, which sets the depth range.
 */
function fitShadowCamera(light: DirectionalLight, camera: Camera, position: number): void {
  const shadow = light.shadow;
  const shadowCamera = shadow.camera;
  shadowCamera.position.copy(light.position);
  shadowCamera.lookAt(0, 0, 0);
  shadowCamera.updateMatrixWorld();
  const toLight = shadowCamera.matrixWorldInverse;

  const top = Math.max(craneTop(position), position >= lanternExtent.start ? lanternExtent.top : -Infinity);
  camera.getWorldDirection(forward);
  let reach = 1;
  let i = 0;
  for (const [x, z] of reefCorners) {
    for (const y of [receiverFloor, top]) {
      const corner = worldBox[i++];
      if (!corner) continue;
      corner.set(x, y, z);
      reach = Math.max(reach, ray.copy(corner).sub(camera.position).dot(forward));
      corner.applyMatrix4(toLight);
    }
  }
  boundsOf(worldBox, boxBounds);

  view[0]?.copy(camera.position).applyMatrix4(toLight);
  corners.forEach(([x, y], k) => {
    ray.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
    const along = Math.max(ray.dot(forward), 1e-3);
    view[k + 1]?.copy(camera.position).addScaledVector(ray, reach / along).applyMatrix4(toLight);
  });
  boundsOf(view, viewBounds);

  let left = Math.max(boxBounds.minX, viewBounds.minX);
  let right = Math.min(boxBounds.maxX, viewBounds.maxX);
  let bottom = Math.max(boxBounds.minY, viewBounds.minY);
  let up = Math.min(boxBounds.maxY, viewBounds.maxY);
  if (right <= left || up <= bottom) {
    left = boxBounds.minX;
    right = boxBounds.maxX;
    bottom = boxBounds.minY;
    up = boxBounds.maxY;
  }
  const mapSize = shadow.mapSize.x;
  const across = stepped(right - left, mapSize);
  const upward = stepped(up - bottom, mapSize);
  left = Math.floor(left / across.texel) * across.texel;
  bottom = Math.floor(bottom / upward.texel) * upward.texel;
  shadowCamera.left = left;
  shadowCamera.right = left + across.size;
  shadowCamera.bottom = bottom;
  shadowCamera.top = bottom + upward.size;
  shadowCamera.near = -boxBounds.maxZ - 1;
  shadowCamera.far = -boxBounds.minZ + 1;
  shadowCamera.updateProjectionMatrix();

  const texel = Math.max(across.texel, upward.texel);
  shadow.radius = filterTexels;
  shadow.normalBias = normalBiasTexels * texel;
  shadow.bias = -depthBias / (shadowCamera.far - shadowCamera.near);
}

/** What the shadow map shows depends on these alone; it is drawn again only when one of them changes. */
export type ShadowState = {
  tier: Tier;
  /** Unit vector toward the light (the sun, or the moon at night). */
  sun: Vector3;
  position: number;
  /** The closing stone's shown progress (lib/build.ts closingShown). */
  closing: number;
  /** Seconds of the hook's release after the closing stone is set (−1 before); it stops changing once released. */
  release: number;
  /** The clockwork's weight's height (lib/lighthouse/lantern.ts weightAt), which the winding moves at a fixed story position. */
  weight: number;
  /** The lens's turn (lib/light.ts), on the scene clock: its bronze frame casts. */
  lens: number;
  /** The parts of the scene drawn so far (lib/store.ts parts). */
  parts: number;
  width: number;
  height: number;
};

export function createShadowState(tier: Tier): ShadowState {
  return { tier, sun: new Vector3(0, 1, 0), position: 0, closing: 0, release: -1, weight: 0, lens: 0, parts: 0, width: 1, height: 1 };
}

/**
 * Seen from further than this many metres (Landfall's way out and back) the shadows are a few pixels, so the map rests as
 * it was last drawn, the turning lens included, until the light has moved by this angle (radians).
 */
const rests = { beyond: 300, turned: 0.05 } as const;

const drawn = { sun: new Vector3(), size: Number.NaN, position: Number.NaN, closing: Number.NaN, release: Number.NaN, weight: Number.NaN, lens: Number.NaN, parts: Number.NaN, width: Number.NaN, height: Number.NaN };

/**
 * Points the light along the sun or the moon and keeps its shadow for the tier: the map at its size, drawn again
 * whenever what it shows has changed (the story position, the closing stone and its hook, the weight, the lens's turn, the screen), and only while
 * the light is up and shines; seen from far out at sea it rests (rests); on tiers without one no map at all, its memory freed and its term off, and the materials'
 * contact shading instead.
 */
export function updateSunShadow(light: DirectionalLight, camera: Camera, state: ShadowState): void {
  light.position.copy(state.sun).multiplyScalar(lightDistance);
  const shadow = light.shadow;
  const size = state.tier.shadowMapSize;
  const { r, g, b } = light.color;
  const on = size > 0 && state.sun.y > sunUpFrom && r + g + b > 0;
  sunShadowUniforms.uContactShade.value = size > 0 ? 0 : 1;
  shadow.autoUpdate = false;
  shadow.intensity = on ? 1 : 0;
  if (!on) {
    drawn.size = Number.NaN;
    if (size === 0 && shadow.map) {
      shadow.map.dispose();
      shadow.map = null;
    }
    return;
  }
  if (shadow.mapSize.x !== size) shadow.mapSize.set(size, size);
  const same =
    drawn.size === size &&
    drawn.position === state.position &&
    drawn.closing === state.closing &&
    drawn.release === state.release &&
    drawn.weight === state.weight &&
    drawn.lens === state.lens &&
    drawn.parts === state.parts &&
    drawn.width === state.width &&
    drawn.height === state.height;
  if (same) return;
  const far = Math.hypot(camera.position.x, camera.position.z) > rests.beyond;
  if (far && drawn.size === size && drawn.parts === state.parts && drawn.sun.angleTo(state.sun) < rests.turned) return;
  drawn.sun.copy(state.sun);
  drawn.size = size;
  drawn.position = state.position;
  drawn.closing = state.closing;
  drawn.release = state.release;
  drawn.weight = state.weight;
  drawn.lens = state.lens;
  drawn.parts = state.parts;
  drawn.width = state.width;
  drawn.height = state.height;
  fitShadowCamera(light, camera, state.position);
  shadow.needsUpdate = true;
}
