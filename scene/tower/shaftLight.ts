import { Color, SRGBColorSpace } from "three";
import { float, floatArray } from "@/lib/lighthouse/glsl";
import { palette } from "@/lib/palette";

/**
 * The light inside the shaft (docs/ART_DIRECTION.md, Scene and rendering, Light): the open sky and sea light a point in
 * the bore only through the section's cut and over the top of the complete courses; the kept half's wall and the
 * entrance floor hide the rest and give back the light that falls on them: the sun through the cut where it reaches
 * the wall, and the sky. Needs skyGlsl and contactGlsl before it (the sun, the sky's irradiance, the bore, the solid
 * base's top, uSection and uTowerSpan).
 */

/** Directions over the hemisphere around a normal, cosine-weighted (a Fibonacci spiral): (x, y) across, z along it. */
const rayCount = 16;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const rays = Array.from({ length: rayCount }, (_, i) => {
  const across = Math.sqrt((i + 0.5) / rayCount);
  const angle = i * goldenAngle;
  return [across * Math.cos(angle), across * Math.sin(angle), Math.sqrt(1 - across * across)];
}).flat();

/**
 * What the stone around gives back: the granite's albedo, linear (its base colour at the mean shade of
 * scene/reef/rock.ts graniteSurface), raised as a fill for the light that bounces more than once, so the shade inside
 * reads a little darker and less blue than the tower's shade outside (docs/ART_DIRECTION.md, Light).
 */
const granite = new Color().setStyle(palette.granite, SRGBColorSpace);
const wallAlbedo = 0.76 * 3.5;

/** A point counts as inside the shaft up to this far beyond the bore and below the solid base's top (metres). */
const margin = 0.05;

export const shaftLightGlsl = /* glsl */ `
const int SHAFT_RAYS = ${rayCount};
${floatArray("shaftRay", rays)}

bool inShaft(vec3 p) {
  float reach = towerBore + ${float(margin)};
  return p.y > towerSolidTop - ${float(2 * margin)} && dot(p.xz, p.xz) < reach * reach;
}

// The share of the open sky's light (its irradiance and reflections) that reaches p with normal n: 1 outside the
// shaft; inside it, rays that leave through the cut (unless they meet the floor first) or over the top of the
// complete courses see the sky and the sea, the others stone (shaftBounce).
float shaftSkyOpen(vec3 p, vec3 n) {
  if (!inShaft(p)) return 1.0;
  float floorY = towerSolidTop - ${float(margin)};
  float top = max(uTowerSpan.y, towerSolidTop);
  vec3 across = abs(n.y) < 0.9 ? normalize(vec3(n.z, 0.0, -n.x)) : normalize(vec3(1.0, 0.0, 0.0) - n * n.x);
  vec3 other = cross(n, across);
  float side = max(uSection.z - dot(uSection.xy, p.xz), 0.0);
  float inside = dot(p.xz, p.xz) - towerBore * towerBore;
  float open = 0.0;
  for (int i = 0; i < SHAFT_RAYS; i++) {
    vec3 d = across * shaftRay[3 * i] + other * shaftRay[3 * i + 1] + n * shaftRay[3 * i + 2];
    float level = max(length(d.xz), 1e-4);
    vec2 heading = d.xz / level;
    float rise = d.y / level;
    float along = dot(p.xz, heading);
    float toWall = -along + sqrt(max(along * along - inside, 0.0));
    float facing = dot(uSection.xy, heading);
    float toCut = facing > 1e-4 ? side / facing : 1e4;
    float soft = 0.05 + 0.1 * min(toWall, toCut);
    float outCut = smoothstep(-soft, soft, p.y + toCut * rise - floorY);
    float outTop = smoothstep(-soft, soft, p.y + toWall * rise - top);
    open += mix(outTop, outCut, smoothstep(-soft, soft, toWall - toCut));
  }
  return open / float(SHAFT_RAYS);
}

// The irradiance the stone of the bore gives back to a point that sees it over the share 1 - open of its hemisphere:
// its albedo times the light on it, the sun on the share of the wall it reaches through the cut (all of the back of
// the bore when it shines straight in, none once it stands behind the kept half) and the sky through the cut.
vec3 shaftBounce(float open) {
  if (open >= 1.0) return vec3(0.0);
  vec3 sun = uSunDirection;
  float level = length(sun.xz);
  float into = level > 1e-4 ? clamp(dot(sun.xz / level, uSection.xy), 0.0, 1.0) : 0.0;
  float reached = sun.y > 0.0 ? max(1.0 - acos(into) * ${float(2 / Math.PI)}, 0.0) : 0.0;
  vec3 onWall = uSunLight * (0.5 * reached * level) + 0.5 * skyIrradiance(vec3(uSection.x, 0.0, uSection.y));
  return (1.0 - open) * vec3(${float(granite.r * wallAlbedo)}, ${float(granite.g * wallAlbedo)}, ${float(granite.b * wallAlbedo)}) * onWall;
}
`;
