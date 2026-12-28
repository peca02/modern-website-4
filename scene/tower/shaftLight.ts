import { Color, SRGBColorSpace, type IUniform } from "three";
import { boardArrival, lanternArrival } from "@/lib/build";
import { float, floatArray } from "@/lib/lighthouse/glsl";
import { deck, storeys } from "@/lib/lighthouse/interior";
import { lanternParts } from "@/lib/lighthouse/lantern";
import { masonryTop } from "@/lib/lighthouse/tower";
import { boards } from "@/lib/lighthouse/rooms";
import { palette } from "@/lib/palette";

/**
 * The light inside the shaft (docs/ART_DIRECTION.md, Scene and rendering, Light): the open sky and sea light a point in
 * the bore only through the section's cut and over the top of the complete courses; the kept half's wall and the
 * entrance floor hide the rest and give back the light that falls on them: the sun through the cut where it reaches
 * the wall, and the sky. As the tower closes at the end of Rooms (uSectionClosed) the light through the cut fades out
 * with it, and the whole tower is dark inside but for its open top. Needs skyGlsl and contactGlsl before it (the sun,
 * the sky's irradiance, the bore, the solid base's top, uSection, uSectionClosed and uTowerSpan).
 */

/** Directions over the hemisphere around a normal, cosine-weighted (a Fibonacci spiral): (x, y) across, z along it. */
const rayCount = 16;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const rays = Array.from({ length: rayCount }, (_, i) => {
  const across = Math.sqrt((i + 0.5) / rayCount);
  const angle = i * goldenAngle;
  return [across * Math.cos(angle), across * Math.sin(angle), Math.sqrt(1 - across * across)];
});

/**
 * One coordinate of the rays, four to a vec4. The shaders follow four rays at once, in a loop no compiler can unroll: ray by
 * ray, unrolled, Direct3D's compiler took seven to ten seconds for each of the seven programs that hold them; ray by ray in
 * such a loop the graphics card took longer to draw.
 */
function rayGroups(name: string, coordinate: 0 | 1 | 2): string {
  const groups = Array.from({ length: rayCount / 4 }, (_, group) => rays.slice(4 * group, 4 * group + 4).map((ray) => float(ray[coordinate] ?? 0)));
  return `const vec4 ${name}[${groups.length}] = vec4[${groups.length}](${groups.map((group) => `vec4(${group.join(", ")})`).join(", ")});`;
}

/**
 * What the stone around gives back: the granite's albedo, linear (its base colour at the mean shade of
 * scene/reef/rock.ts graniteSurface), raised as a fill for the light that bounces more than once, so the shade inside
 * reads a little darker and less blue than the tower's shade outside (docs/ART_DIRECTION.md, Light).
 */
const granite = new Color().setStyle(palette.granite, SRGBColorSpace);
const wallAlbedo = 0.76 * 3.5;

/**
 * The floors laid in Rooms, by storey from the water storey up, and the deck laid in Lantern and lens over the watch
 * room: each one's level (the middle of its boards or slabs) and, every frame, the share of its parts in place
 * (updateShaftLight), which is the share of the light it stops.
 */
const floorStoreys = storeys.filter((storey) => boards.some((board) => board.storey === storey.index));
const deckParts = lanternParts.filter((part) => part.group === "deck");
const floorLevels = [
  ...floorStoreys.map((storey) => {
    const board = boards.find((b) => b.storey === storey.index);
    return board ? (board.top + board.bottom) / 2 : storey.floor;
  }),
  (deck.underside + deck.top) / 2,
];
const floorArrivals = [
  ...floorStoreys.map((storey) => boards.filter((board) => board.storey === storey.index).map((board) => boardArrival[board.id] ?? ([0, 0] as const))),
  deckParts.map((part) => lanternArrival[part.id] ?? ([0, 0] as const)),
];

/** No floor is laid whole. */
const noLid = -1000;
/** A floor shades a point from this far under it on (metres), and the shade's edge is at most this soft (shaftSkyOpen). */
const beyondFloor = 0.014;
const softest = 0.6;

export const shaftLightUniforms = {
  uFloorLaid: { value: floorLevels.map(() => 0) },
  /** Given as a uniform, so no compiler unrolls the loop over them. */
  uShaftRayGroups: { value: rayCount / 4 },
  /**
   * Where the rays' answer is known without them: below the highest floor laid whole under the deck no light comes from the
   * top (a height, metres), and while no floor is laid none stops it. They were half the climb's work for nothing.
   */
  uShaftLid: { value: noLid },
  uAnyFloor: { value: false },
} satisfies Record<string, IUniform>;

/** Sets each floor's laid share from the story position, the mean of its parts' progress through their arrival, and what follows from them. */
export function updateShaftLight(position: number): void {
  const laid = shaftLightUniforms.uFloorLaid.value;
  floorArrivals.forEach((arrivals, floor) => {
    let sum = 0;
    for (const [start, set] of arrivals) sum += Math.min(Math.max((position - start) / Math.max(set - start, 1e-6), 0), 1);
    laid[floor] = arrivals.length > 0 ? sum / arrivals.length : 0;
  });
  shaftLightUniforms.uAnyFloor.value = laid.some((share) => share > 0);
  let lid: number = noLid;
  floorLevels.forEach((level, floor) => {
    if ((laid[floor] ?? 0) >= 1 && level < masonryTop - softest) lid = Math.max(lid, level - beyondFloor);
  });
  shaftLightUniforms.uShaftLid.value = lid;
}

/** A point counts as inside the shaft up to this far beyond the bore and below the solid base's top (metres). */
const margin = 0.05;
/** About half an opening's width at the tower's face (metres): how far into the wall its mouth still shows much sky. */
const openingMouth = 0.5;

export const shaftLightGlsl = /* glsl */ `
uniform float uShaftLid;
uniform bool uAnyFloor;
uniform int uShaftRayGroups;
${rayGroups("shaftRayAcross", 0)}
${rayGroups("shaftRayOther", 1)}
${rayGroups("shaftRayAlong", 2)}
const int SHAFT_FLOORS = ${floorLevels.length};
${floatArray("shaftFloorLevel", floorLevels)}
uniform float uFloorLaid[SHAFT_FLOORS];

bool inShaft(vec3 p) {
  float reach = towerBore + ${float(margin)};
  return p.y > towerSolidTop - ${float(2 * margin)} && dot(p.xz, p.xz) < reach * reach;
}

// A face in the wall's thickness above the solid base (the door's passage, a window's reveals, sill and head): once
// the tower is closed, only the opening's outer end shows it the sky, a share that falls with its depth into the wall
// (the opening's mouth seen from a face along it); the tower's outer face and the faces outside the masonry keep the
// whole sky, and so does all of it while the section is open, when the bore beyond is lit through the cut.
float openingSkyOpen(vec3 p, vec3 n) {
  if (uSectionClosed <= 0.0 || p.y < towerSolidTop - ${float(2 * margin)} || p.y > ${float(masonryTop - margin)}) return 1.0;
  float r = length(p.xz);
  float depth = towerRadius(p.y) - r;
  if (depth <= 0.0 || dot(n.xz, p.xz) > 0.7 * r) return 1.0;
  float mouth = ${float(openingMouth)} / (${float(openingMouth)} + depth);
  float share = mix(1.0, 0.5 * mouth * mouth, smoothstep(0.0, ${float(margin)}, depth));
  return mix(1.0, share, uSectionClosed);
}

// For the four rays of a group, the share of light that passes the laid floors on the way from p up or down to the height
// each reaches. A floor counts once it lies more than a centimetre beyond p, so a board's own faces and what stands on it
// are not shaded by it.
vec4 shaftFloorsPass(float y, vec4 reaches, vec4 rise, vec4 soft) {
  vec4 pass = vec4(1.0);
  if (!uAnyFloor) return pass;
  vec4 way = mix(vec4(-1.0), vec4(1.0), greaterThanEqual(rise, vec4(0.0)));
  for (int i = 0; i < SHAFT_FLOORS; i++) {
    float level = shaftFloorLevel[i];
    vec4 beyond = smoothstep(vec4(0.006), vec4(${float(beyondFloor)}), way * (level - y));
    vec4 reached = smoothstep(-soft, soft, way * (reaches - level));
    pass *= 1.0 - uFloorLaid[i] * beyond * reached;
  }
  return pass;
}

// The share of the open sky's light (its irradiance and reflections) that reaches p with normal n: outside the
// shaft 1, or an opening's share in the wall's thickness (openingSkyOpen); inside it, rays that leave through the cut (unless they meet the entrance floor or a laid floor first) or
// over the top of the complete courses (unless a laid floor lies between) see the sky and the sea, the others stone
// (shaftBounce). As the tower closes, each ray's answer moves to the whole tower's, where only the top is open; it
// reads the plane's offset only while the cut-away half is not wholly shown.
float shaftSkyOpen(vec3 p, vec3 n) {
  if (!inShaft(p)) return openingSkyOpen(p, n);
  // Under a floor that is laid whole nothing comes from the top, and once the tower is closed nothing from anywhere else.
  if (uSectionClosed >= 1.0 && p.y < uShaftLid) return 0.0;
  float floorY = towerSolidTop - ${float(margin)};
  float top = max(uTowerSpan.y, towerSolidTop);
  vec3 across = abs(n.y) < 0.9 ? normalize(vec3(n.z, 0.0, -n.x)) : normalize(vec3(1.0, 0.0, 0.0) - n * n.x);
  vec3 other = cross(n, across);
  float side = max(uSection.z - dot(uSection.xy, p.xz), 0.0);
  float inside = dot(p.xz, p.xz) - towerBore * towerBore;
  float open = 0.0;
  for (int i = 0; i < uShaftRayGroups; i++) {
    vec4 dx = across.x * shaftRayAcross[i] + other.x * shaftRayOther[i] + n.x * shaftRayAlong[i];
    vec4 dy = across.y * shaftRayAcross[i] + other.y * shaftRayOther[i] + n.y * shaftRayAlong[i];
    vec4 dz = across.z * shaftRayAcross[i] + other.z * shaftRayOther[i] + n.z * shaftRayAlong[i];
    vec4 perLevel = 1.0 / max(sqrt(dx * dx + dz * dz), vec4(1e-4));
    dx *= perLevel;
    dz *= perLevel;
    vec4 rise = dy * perLevel;
    vec4 along = p.x * dx + p.z * dz;
    vec4 toWall = sqrt(max(along * along - inside, vec4(0.0))) - along;
    vec4 wallY = p.y + toWall * rise;
    vec4 overTop = max(wallY, vec4(top));
    vec4 cut = vec4(0.0);
    if (uSectionClosed < 1.0) {
      vec4 facing = uSection.x * dx + uSection.y * dz;
      vec4 toCut = mix(vec4(1e4), side / max(facing, vec4(1e-4)), greaterThan(facing, vec4(1e-4)));
      vec4 soft = 0.05 + 0.1 * min(toWall, toCut);
      vec4 cutY = p.y + toCut * rise;
      vec4 byCut = smoothstep(-soft, soft, toWall - toCut);
      // How much of each ray leaves through the cut and over the top; where all four meet stone there are no floors to pass.
      vec4 outCut = byCut * smoothstep(-soft, soft, cutY - floorY);
      vec4 outTop = (1.0 - byCut) * smoothstep(-soft, soft, wallY - top);
      if (dot(outCut, vec4(1.0)) > 0.0) cut += outCut * shaftFloorsPass(p.y, cutY, rise, soft);
      if (dot(outTop, vec4(1.0)) > 0.0) cut += outTop * shaftFloorsPass(p.y, overTop, rise, soft);
    }
    vec4 whole = vec4(0.0);
    if (uSectionClosed > 0.0) {
      vec4 soft = 0.05 + 0.1 * toWall;
      whole = smoothstep(-soft, soft, wallY - top);
      if (dot(whole, vec4(1.0)) > 0.0) whole *= shaftFloorsPass(p.y, overTop, rise, soft);
    }
    open += dot(mix(cut, whole, uSectionClosed), vec4(1.0));
  }
  return open / ${float(rayCount)};
}

// The irradiance the stone of the bore gives back to a point that sees it over the share 1 - open of its hemisphere:
// its albedo times the light on it, the sun on the share of the wall it reaches through the cut (all of the back of
// the bore when it shines straight in, none once it stands behind the kept half) and the sky through the cut, both
// fading out as the tower closes.
vec3 shaftBounce(float open) {
  if (open >= 1.0) return vec3(0.0);
  vec3 sun = uSunDirection;
  float level = length(sun.xz);
  float into = level > 1e-4 ? clamp(dot(sun.xz / level, uSection.xy), 0.0, 1.0) : 0.0;
  float reached = sun.y > 0.0 ? max(1.0 - acos(into) * ${float(2 / Math.PI)}, 0.0) : 0.0;
  vec3 onWall = uSunLight * (0.5 * reached * level) + 0.5 * skyIrradiance(vec3(uSection.x, 0.0, uSection.y));
  return (1.0 - open) * (1.0 - uSectionClosed) * vec3(${float(granite.r * wallAlbedo)}, ${float(granite.g * wallAlbedo)}, ${float(granite.b * wallAlbedo)}) * onWall;
}
`;
