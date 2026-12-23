import { Color, SRGBColorSpace, type IUniform, type Vector3 } from "three";
import type { CSMPatchMap } from "three-custom-shader-material/vanilla";
import { seaState } from "@/lib/beats";
import { float } from "@/lib/lighthouse/glsl";
import { reefTop, strataThickness } from "@/lib/lighthouse/reef";
import { highestCrest } from "@/lib/lighthouse/sea";
import { highWater, meanSeaLevel, tideHeight } from "@/lib/lighthouse/tide";
import { createStorm, rainLine, stormAt, wetLine } from "@/scene/direction";
import { handLampFragmentGlsl, handLampParsGlsl } from "@/scene/handLamp";
import { lampFragmentGlsl, lampParsGlsl } from "@/scene/lantern/lampLight";

/** How far above still water the swell keeps the rock wet, in metres at a sea state of 1. */
const splash = 1.1;
/** The storm whole reaches this many times as high again, as its crests stand to the swell's. */
const stormSplash = highestCrest(0, 1) / highestCrest(1, 0);
const storm = createStorm();

/**
 * The water rockSurface reads, into `out`: still water at this tide level (0–1), the wet line the tide left (counting
 * only what it did after `since`, the story position at which a face was cut) or the storm's rain wets it to, and the
 * swell's reach above still water.
 */
export function rockWater(position: number, tideLevel: number, since: number, out: Vector3): Vector3 {
  const wet = Math.max(wetLine(position, since), rainLine(position));
  return out.set(tideHeight(tideLevel), wet, splash * (seaState(position) + stormSplash * stormAt(position, storm).sea));
}

/**
 * Dry wrack, a dark olive-brown. It exists only in the scene, never in the page palette (lib/palette.ts), which
 * check-palette compares with the CSS and the art direction.
 */
const weedColour = new Color().setRGB(0.29, 0.27, 0.15, SRGBColorSpace);

/**
 * The Anvil's gneiss as a surface: rockSurface gives the albedo, roughness, bumped world normal and weed canopy at a
 * world point from its geometric normal, the pixel's footprint, the sky the rock around leaves open (occlusion) and
 * the water (still water, the wet line the tide left, the swell's reach above still water, metres). `fresh` is 0 for
 * the weathered reef and 1 for faces the masons have just cut: no weed or tide stain, flatter, paler, the bedding
 * plain. Needs noiseGlsl and reefGlsl before it.
 */
export const rockGlsl = /* glsl */ `
void rockSurface(vec3 p, vec3 n, float footprint, float occlusion, vec3 water, float fresh, vec3 base,
    out vec3 albedo, out float roughness, out vec3 bumped, out float canopy) {
  // Relief finer than the mesh: triplanar gradient noise, smooth at the largest scale and creased into sharp
  // fractures below it, faded where a pixel covers it; the slopes that fade out roughen the surface instead. A cut
  // face keeps little of the broad relief and the tool's finer pitting.
  vec3 weights = pow(abs(n), vec3(4.0));
  weights /= weights.x + weights.y + weights.z;
  vec3 broad = vec3(0.0);
  vec3 relief = vec3(0.0);
  float grain = 0.0;
  float lost = 0.0;
  float wavelength = 0.6;
  float depth = 0.16;
  for (int i = 0; i < 4; i++) {
    float keep = 1.0 - smoothstep(0.25, 0.6, footprint / wavelength);
    float slope = depth / wavelength * (i == 0 ? 1.0 - 0.85 * fresh : 1.0 - 0.8 * fresh);
    lost += (1.0 - keep * keep) * 0.5 * slope * slope;
    if (keep > 0.0) {
      vec2 shift = vec2(5.3, 1.7) * float(i);
      vec3 a = gradientNoise(p.zy / wavelength + shift);
      vec3 b = gradientNoise(p.xz / wavelength + shift);
      vec3 c = gradientNoise(p.xy / wavelength + shift);
      // Weathering creases the finer relief into fractures; a cut keeps the tool's even pitting.
      if (i > 0) {
        a = mix(vec3(abs(a.x) - 0.25, sign(a.x) * a.yz), a, fresh);
        b = mix(vec3(abs(b.x) - 0.25, sign(b.x) * b.yz), b, fresh);
        c = mix(vec3(abs(c.x) - 0.25, sign(c.x) * c.yz), c, fresh);
      }
      grain += keep * (weights.x * a.x + weights.y * b.x + weights.z * c.x);
      vec3 octave = keep * slope * (weights.x * vec3(0.0, a.z, a.y) + weights.y * vec3(b.y, 0.0, b.z) + weights.z * vec3(c.y, c.z, 0.0));
      if (i == 0) broad = octave;
      else relief += octave;
    }
    wavelength *= 0.33;
    depth *= 0.4;
  }

  // Tone: broad mottling, a shade per layer of the bedding, the grain, and dark joints and hollows. A cut shows the
  // gneiss without its tidal stain, paler, banded along its layers: broad soft bands and fine foliation, each fading
  // where a pixel is wider than it.
  float mottle = 0.6 * gradientNoise(p.xz / 2.7 + 3.1).x + 0.4 * gradientNoise(p.xz / 7.9 - 1.3).x;
  float stratum = reefStratum(p) + 0.18 * gradientNoise(p.xz / 6.0 + 8.4).x;
  float layer = noiseGradient(vec2(floor(stratum + 0.5), 17.0)).x;
  float tone = 1.0 + 0.2 * mottle + 0.14 * layer + 0.25 * grain;
  if (fresh > 0.0) {
    // Each layer its own shade, the boundaries a few centimetres soft (wider where a pixel is), seen on steep faces;
    // on a level floor the layers' edges would only draw stripes.
    float boundary = floor(stratum + 0.5);
    float softness = max(0.05, 1.5 * footprint / ${float(strataThickness)});
    float shade = mix(noiseGradient(vec2(boundary - 1.0, 17.0)).x, noiseGradient(vec2(boundary, 17.0)).x,
      smoothstep(-softness, softness, stratum + 0.5 - boundary));
    float steep = 1.0 - abs(n.y);
    float bands = 1.4 * gradientNoise(vec2(stratum * 1.3, 17.0)).x;
    float wobble = 0.25 * gradientNoise(p.xz / 1.7 - 2.2).x;
    float fine = 0.6 * sin(6.2831853 * (stratum * 7.0 + wobble)) * (1.0 - smoothstep(0.01, 0.03, footprint));
    fine += 0.4 * sin(6.2831853 * (stratum * 19.0 + 2.0 * wobble)) * (1.0 - smoothstep(0.004, 0.012, footprint));
    float cut = 0.76 + 0.1 * mottle + 0.16 * shade * steep + 0.1 * bands + 0.06 * grain;
    tone = mix(tone, cut * (1.0 + 0.16 * fine), fresh);
  }
  // The joint's crack: a line a few centimetres wide, widened and faded where a pixel is wider.
  vec2 jointSlope;
  float jointOffset;
  float jointStrength;
  float groove = reefJoint(p.xz, jointSlope, jointOffset, jointStrength);
  float crackWidth2 = 0.0016 + 0.25 * footprint * footprint;
  float crack = jointStrength * sqrt(0.0016 / crackWidth2) * exp(-jointOffset * jointOffset / crackWidth2);
  float hollow = 1.0 - smoothstep(0.5, 0.95, occlusion);
  tone *= (1.0 - 0.8 * crack) * (1.0 - 0.25 * groove * (1.0 - fresh)) * (1.0 - 0.4 * hollow);

  // Wet: below the line the tide left, drying in patches from the top, and within the swell's reach; cracks and
  // hollows hold water longer, and it stands on flat ledges a while.
  float edge = 0.3 * gradientNoise(p.xz * 0.45 + 2.0).x + 0.12 * gradientNoise(p.xz * 1.7 - 4.0).x;
  float held = 0.5 * crack + 0.4 * hollow;
  float freshWater = 1.0 - smoothstep(water.y - 0.8, water.y, p.y + edge - held);
  float swell = 1.0 - smoothstep(water.x, water.x + water.z, p.y + 0.5 * edge);
  float wet = max(freshWater, swell);
  float pool = wet * smoothstep(0.988, 0.998, n.y) * smoothstep(-0.1, 0.25, gradientNoise(p.xz * 0.6 + 7.7).x);
  float intertidal = (1.0 - fresh) * (1.0 - smoothstep(${float(highWater - 0.4)}, ${float(highWater + 0.2)}, p.y + edge));

  // The wet film drains unevenly: patches of rough grain go matte and paler first, smooth faces stay dark and glossy.
  float film = smoothstep(-0.25, 0.35, gradientNoise(p.xz * 0.55 + 4.4).x + 0.5 * grain);

  // Weed: below about mean sea level wrack covers the rock, its upper edge wandering and frayed, reaching higher
  // in gullies, cracks and hollows, never onto the top. The fronds lie over the creased relief in soft lumps; lying
  // every way, they widen the highlight like relief too fine for the pixel, and the canopy hides the sky's
  // reflection and the sun's glint from all but the fronds on top of the clumps.
  float weedEdge = 0.7 * gradientNoise(p.xz / 2.6 + 5.6).x + 0.3 * gradientNoise(p.xz / 1.0 - 7.3).x
    + 0.14 * gradientNoise(p.xz / 0.3 + 1.9).x;
  float weedReach = 0.35 * crack + 0.3 * groove + 0.45 * hollow;
  float weedLine = min(${float(meanSeaLevel)} + weedEdge + weedReach, ${float(reefTop - 0.25)});
  float weed = (1.0 - fresh) * (1.0 - smoothstep(weedLine - 0.08, weedLine + 0.05, p.y));
  float clump = 0.6 * gradientNoise(p.xz / 1.1 + 2.9).x + 0.4 * gradientNoise(p.xz / 0.35 - 1.1).x;
  vec3 weedAlbedo = vec3(${float(weedColour.r)}, ${float(weedColour.g)}, ${float(weedColour.b)});
  weedAlbedo *= (1.0 + 0.3 * clump) * (1.0 - 0.3 * crack) * mix(1.0, 0.55, wet);
  vec3 lumps = vec3(0.0);
  float lumpSlope = 0.27;
  float lumpKeep = 1.0 - smoothstep(0.25, 0.6, footprint / 0.45);
  if (weed > 0.0 && lumpKeep > 0.0) {
    vec3 a = gradientNoise(p.zy / 0.45 + 9.1);
    vec3 b = gradientNoise(p.xz / 0.45 + 9.1);
    vec3 c = gradientNoise(p.xy / 0.45 + 9.1);
    lumps = lumpKeep * lumpSlope * (weights.x * vec3(0.0, a.z, a.y) + weights.y * vec3(b.y, 0.0, b.z) + weights.z * vec3(c.y, c.z, 0.0));
  }
  relief = mix(broad + relief, 0.5 * broad + lumps, weed);
  lost = mix(lost, 0.02 + (1.0 - lumpKeep * lumpKeep) * 0.5 * lumpSlope * lumpSlope, weed);
  canopy = weed * (0.92 - 0.4 * smoothstep(0.15, 0.55, clump));

  albedo = base * tone;
  albedo *= mix(1.0, 0.6, intertidal);
  albedo *= mix(1.0, mix(0.58, 0.38, film), wet);
  albedo = mix(albedo, weedAlbedo, weed);
  roughness = mix(0.86, 0.74, intertidal);
  roughness = mix(roughness, mix(0.62, 0.3, film), wet);
  roughness = mix(roughness, mix(0.6, mix(0.28, 0.36, film), wet), weed);
  roughness = mix(roughness, 0.05, pool);
  // Relief too fine for the pixel widens the highlight (GGX: alpha squared grows by twice the slope variance).
  float alpha = roughness * roughness;
  roughness = sqrt(sqrt(alpha * alpha + 2.0 * lost * (1.0 - pool)));

  bumped = normalize(n - (relief - dot(relief, n) * n));
  bumped = normalize(mix(bumped, vec3(0.0, 1.0, 0.0), pool));
}
`;

/**
 * The sky and the sea around light the rock (irradiance and reflections from skyGlsl, less what the rock around
 * hides: `occlusion`, and less what the weed hides: `canopy`), the sun as far as `sunlit` lets it through (the
 * contact shading of scene/sunShadow.ts), the keeper's hand lamp whatever `sunlit` says (scene/handLamp.ts; the
 * material takes handLampUniforms), the lamp inside the lantern's room (scene/lantern/lampLight.ts; the material takes
 * lampUniforms), and the height fog stands between it and the eye before tone mapping, as for
 * the sea and the sky. The arguments name the fragment shader's GLSL values.
 */
export function rockPatchMap(world: string, occlusion: string, canopy: string, sunlit = "1.0"): CSMPatchMap {
  return {
    "*": {
      "#include <lights_pars_begin>": {
        type: "fs",
        value: /* glsl */ `
          #include <lights_pars_begin>
          ${handLampParsGlsl}
          ${lampParsGlsl}
        `,
      },
      "#include <lights_fragment_maps>": {
        type: "fs",
        value: /* glsl */ `
          #include <lights_fragment_maps>
          {
            float sunlit = ${sunlit};
            reflectedLight.directDiffuse *= sunlit;
            reflectedLight.directSpecular *= sunlit;
            // No reflection of the moon outshines its disc: its light is set far above its disc's share so the tower
            // reads at night, so a highlight on polished metal (the copper dome's) is held, hue kept, to the disc's
            // radiance in every channel.
            if (uMoon.w > 0.5) {
              vec3 over = reflectedLight.directSpecular / max(uSunDisc, vec3(1e-6));
              float most = max(over.r, max(over.g, over.b));
              if (most > 1.0) reflectedLight.directSpecular /= most;
            }
            ${handLampFragmentGlsl}
            ${lampFragmentGlsl(world)}
            vec3 skyNormal = inverseTransformDirection(geometryNormal, viewMatrix);
            vec3 skyMirror = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
            float skyOpen = ${occlusion};
            iblIrradiance += skyIrradiance(skyNormal) * skyOpen;
            float nDotV = saturate(dot(geometryNormal, geometryViewDir));
            float specularOpen = saturate(pow(nDotV + skyOpen, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + skyOpen);
            radiance += skySpecular(skyMirror, skyNormal, material.roughness) * specularOpen * (1.0 - ${canopy});
            reflectedLight.directSpecular *= 1.0 - ${canopy};
          }
        `,
      },
      "#include <opaque_fragment>": {
        type: "fs",
        value: /* glsl */ `
          #include <opaque_fragment>
          gl_FragColor.rgb = applyFog(gl_FragColor.rgb, ${world});
        `,
      },
    },
  };
}

/**
 * The rain's water running off the dressed stones, as it takes the moon (docs/ART_DIRECTION.md, Signature moments 7):
 * upright faces cannot send a high moon to an eye at their own height, but the wet rounded arrises along the tops of the
 * stones and the runs down their faces turn every way, so they glint in a band up the side that faces half way between
 * the moon and the eye. The radiance per unit of the light, averaged over the pixel; `below` is the distance down from
 * the stone's top arris. Needs noiseGlsl and skyGlsl before it.
 */
export const rainUniforms = {
  /** How wet the storm's rain has made the tower, 0 to 1 (scene/direction.ts rainWetness; scene/tower/Courses.tsx sets it). */
  uRainWet: { value: 0 },
} satisfies Record<string, IUniform>;

export const wetGlintGlsl = /* glsl */ `
uniform float uRainWet;
float wetGlint(vec3 p, vec3 n, float footprint, float below, float seed) {
  // Only the tower's own face, not the stones' ends inside the open joints.
  if (uRainWet <= 0.0 || abs(n.y) > 0.5 || dot(n.xz, p.xz) < 0.9 * length(n.xz) * length(p.xz)) return 0.0;
  vec2 between = normalize(normalize(cameraPosition - p) + uSunDirection).xz;
  float facing = dot(normalize(n.xz), between / max(length(between), 1e-4));
  float band = exp(-6.0 * (1.0 - facing)) * smoothstep(0.0, 0.2, dot(n, uSunDirection));
  // Round the tower in metres at a middling radius, so the runs stay upright as it widens; the seam lies away from the eye.
  float along = 4.0 * atan(p.z, -p.x);
  float width = max(0.02, footprint);
  float arris = (1.0 - smoothstep(0.4 * width, 1.4 * width, below)) * 0.02 / width;
  arris *= 0.9 * smoothstep(-0.25, 0.45, gradientNoise(vec2(along * 1.7, p.y * 2.3) + seed * 9.0).x);
  // The runs creep down as the stone drains.
  float run = gradientNoise(vec2(along * 1.9, p.y * 0.8 + 0.12 * uCloud.w) + 5.1).x + 0.6 * gradientNoise(vec2(along * 4.1, p.y * 2.3 + 0.2 * uCloud.w) - 2.7).x;
  run = smoothstep(0.0, 0.7, run) * 0.028;
  return uRainWet * band * (arris + run);
}
`;

/**
 * Dressed granite: rockSurface's tide on a fine-grained stone the masons have dressed. Each block has its own shade
 * (seed 0–1), a speckle of feldspar, quartz and mica too fine to draw at a distance, and the even pitting of the
 * tools; it darkens and turns glossy where the tide has wetted it. Faces the sea reaches (`weathered` 1, not the cut
 * faces of the section) are darker and glossier below the high-water line, its upper edge frayed by the swell.
 * Needs noiseGlsl before it.
 */
export const graniteGlsl = /* glsl */ `
void graniteSurface(vec3 p, vec3 n, float footprint, vec3 water, vec3 base, float seed, float weathered,
    out vec3 albedo, out float roughness, out vec3 bumped) {
  vec3 weights = pow(abs(n), vec3(4.0));
  weights /= weights.x + weights.y + weights.z;
  vec3 relief = vec3(0.0);
  float lost = 0.0;
  float speckle = 0.0;
  float wavelength = 0.12;
  float slope = 0.06;
  for (int i = 0; i < 2; i++) {
    float keep = 1.0 - smoothstep(0.25, 0.6, footprint / wavelength);
    lost += (1.0 - keep * keep) * 0.5 * slope * slope;
    if (keep > 0.0) {
      vec2 shift = vec2(3.7, 8.1) * float(i) + seed * 17.0;
      vec3 a = gradientNoise(p.zy / wavelength + shift);
      vec3 b = gradientNoise(p.xz / wavelength + shift);
      vec3 c = gradientNoise(p.xy / wavelength + shift);
      speckle += keep * (weights.x * a.x + weights.y * b.x + weights.z * c.x);
      relief += keep * slope * (weights.x * vec3(0.0, a.z, a.y) + weights.y * vec3(b.y, 0.0, b.z) + weights.z * vec3(c.y, c.z, 0.0));
    }
    wavelength *= 0.4;
    slope *= 0.8;
  }
  float mottle = gradientNoise(p.xz / 1.3 + p.y * 0.7 + seed * 9.0).x;
  float tone = (0.76 + 0.2 * (seed - 0.5)) * (1.0 + 0.1 * mottle + 0.12 * speckle);

  float edge = 0.12 * gradientNoise(p.xz * 1.7 - 4.0).x;
  float freshWater = 1.0 - smoothstep(water.y - 0.6, water.y, p.y + edge);
  float swell = 1.0 - smoothstep(water.x, water.x + water.z, p.y + 0.5 * edge);
  float wet = max(freshWater, swell);
  float film = smoothstep(-0.2, 0.4, gradientNoise(p.xz * 0.8 + 4.4).x + 0.4 * speckle);

  float tideLine = 0.3 * gradientNoise(p.xz * 0.9 + 2.0).x + 0.1 * gradientNoise(p.xz * 3.1 - 1.0).x;
  float tidal = weathered * (1.0 - smoothstep(${float(highWater - 0.5)}, ${float(highWater + 0.3)}, p.y + tideLine));

  albedo = base * tone * mix(1.0, 0.68, tidal) * mix(1.0, mix(0.6, 0.42, film), wet);
  roughness = mix(mix(0.72, 0.56, tidal), mix(0.55, 0.22, film), wet);
  float alpha = roughness * roughness;
  roughness = sqrt(sqrt(alpha * alpha + 2.0 * lost));
  bumped = normalize(n - (relief - dot(relief, n) * n));
}
`;
