import type { IUniform } from "three";
import { lanternArrival } from "@/lib/build";
import { float } from "@/lib/lighthouse/glsl";
import { deck } from "@/lib/lighthouse/interior";
import { lantern, lanternParts } from "@/lib/lighthouse/lantern";

/**
 * The light inside the lantern (docs/ART_DIRECTION.md, Light): the sky reaches what stands on the deck only through
 * the glazing, between the base plates and the dome, once those are on; the sun likewise where the tier has no shadow
 * map (on High and Medium the map casts the dome's and the frame's shadows). Outside the lantern the shaft's light
 * holds (scene/tower/shaftLight.ts). Needs skyGlsl, contactGlsl and shaftLightGlsl before it.
 */

const progressOf = (ids: readonly number[]) => (position: number) => {
  let sum = 0;
  for (const id of ids) {
    const [start, set] = lanternArrival[id] ?? [0, 0];
    sum += Math.min(Math.max((position - start) / Math.max(set - start, 1e-6), 0), 1);
  }
  return ids.length > 0 ? sum / ids.length : 0;
};

/** Between the base plates' inner and outer faces (lib/lighthouse/lantern.ts lantern.base). */
export const baseMiddle = lantern.glazing - lantern.base.inset - lantern.base.thickness / 2;

const baseShare = progressOf(lanternParts.filter((part) => part.kind === "base plate" || part.kind === "door").map((part) => part.id));
const domeShare = progressOf(lanternParts.filter((part) => part.kind === "sheathing").map((part) => part.id));

export const lanternLightUniforms = {
  /** The share of the lantern's base plates and of its dome in place. */
  uLanternShut: { value: [0, 0] },
} satisfies Record<string, IUniform>;

export function updateLanternLight(position: number): void {
  const shut = lanternLightUniforms.uLanternShut.value;
  shut[0] = baseShare(position);
  shut[1] = domeShare(position);
}

/** Whether a point is in the lantern, and the share of light along a ray from it that leaves through the glazing; needs nothing before it. */
export const lanternPassGlsl = /* glsl */ `
uniform float uLanternShut[2];

bool inLantern(vec3 p) {
  return p.y > ${float(deck.top - 0.02)} && p.y < ${float(lantern.head)} && dot(p.xz, p.xz) < ${float(lantern.glazing * lantern.glazing)};
}

// The base plates stand just inside the glazing's plane: their outer faces, facing out, are outside the lantern.
bool facesInLantern(vec3 p, vec3 n) {
  return inLantern(p) && (dot(p.xz, n.xz) <= 0.0 || dot(p.xz, p.xz) < ${float(baseMiddle * baseMiddle)});
}

// The share of the light along four rays from p (inside the lantern) that leaves through the glazing: the base plates hold
// back what would pass below the sill, the dome what would pass above the head, the deck and the gallery everything lower.
vec4 lanternPass(vec3 p, vec4 dx, vec4 dy, vec4 dz) {
  vec4 perLevel = 1.0 / max(sqrt(dx * dx + dz * dz), vec4(1e-4));
  vec4 along = (p.x * dx + p.z * dz) * perLevel;
  vec4 toGlass = sqrt(max(along * along - dot(p.xz, p.xz) + ${float(lantern.glazing * lantern.glazing)}, vec4(0.0))) - along;
  vec4 y = p.y + toGlass * dy * perLevel;
  vec4 soft = 0.03 + 0.05 * toGlass;
  vec4 overHead = smoothstep(-soft, soft, y - ${float(lantern.head)});
  vec4 underSill = 1.0 - smoothstep(-soft, soft, y - ${float(lantern.sill)});
  vec4 underFloor = 1.0 - smoothstep(-soft, soft, y - ${float(deck.top)});
  return (1.0 - overHead * uLanternShut[1]) * (1.0 - underSill * uLanternShut[0]) * (1.0 - underFloor);
}

float lanternPass(vec3 p, vec3 d) {
  return lanternPass(p, vec4(d.x), vec4(d.y), vec4(d.z)).x;
}
`;

export const lanternLightGlsl = /* glsl */ `
${lanternPassGlsl}

float lanternSkyOpen(vec3 p, vec3 n) {
  vec3 across = abs(n.y) < 0.9 ? normalize(vec3(n.z, 0.0, -n.x)) : normalize(vec3(1.0, 0.0, 0.0) - n * n.x);
  vec3 other = cross(n, across);
  float open = 0.0;
  for (int i = 0; i < uShaftRayGroups; i++) {
    vec4 dx = across.x * shaftRayAcross[i] + other.x * shaftRayOther[i] + n.x * shaftRayAlong[i];
    vec4 dy = across.y * shaftRayAcross[i] + other.y * shaftRayOther[i] + n.y * shaftRayAlong[i];
    vec4 dz = across.z * shaftRayAcross[i] + other.z * shaftRayOther[i] + n.z * shaftRayAlong[i];
    open += dot(lanternPass(p, dx, dy, dz), vec4(1.0));
  }
  return open / float(4 * uShaftRayGroups);
}

// What the sky's share reaches a point of the top with, facing n: inside the lantern through its glazing, below the deck
// the shaft's.
float topSkyOpen(vec3 p, vec3 n) {
  return facesInLantern(p, n) ? lanternSkyOpen(p, n) : shaftSkyOpen(p, n);
}

// What the surroundings give back: inside the lantern a little of the sky off the deck and the frame, in the shaft its stone.
vec3 topBounce(vec3 p, vec3 n, float open) {
  return facesInLantern(p, n) ? (1.0 - open) * 0.12 * skyIrradiance(vec3(0.0, 1.0, 0.0)) : shaftBounce(open);
}

// The sun's direct light: inside the lantern, where no shadow map draws it, past the dome and the base plates.
float topSunlit(vec3 p, vec3 n) {
  if (facesInLantern(p, n)) return mix(1.0, lanternPass(p, uSunDirection), uContactShade);
  return inShaft(p) ? towerSunlight(p) : 1.0;
}
`;
