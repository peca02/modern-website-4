"use client";

import { useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { Color, MeshStandardMaterial, SRGBColorSpace, Vector3, type IUniform } from "three";
import CustomShaderMaterial, { type CSMPatchMap } from "three-custom-shader-material/vanilla";
import { seaState } from "@/lib/beats";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { reefGlsl, reefTop } from "@/lib/lighthouse/reef";
import { highWater, meanSeaLevel, tideHeight } from "@/lib/lighthouse/tide";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { wetLine } from "@/scene/direction";
import { createReefMesh } from "@/scene/reef/reefMesh";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";

/** How far above still water the swell keeps the rock wet, in metres at a sea state of 1. */
const splash = 1.1;

/**
 * Dry wrack, a dark olive-brown. It exists only in the scene, never in the page palette (lib/palette.ts), which
 * check-palette compares with the CSS and the art direction.
 */
const weedColour = new Color().setRGB(0.29, 0.27, 0.15, SRGBColorSpace);

/** Still water, the wet line the tide left (scene/direction.ts) and the swell's reach above the water, in metres. */
const reef = {
  uReefWater: { value: new Vector3() },
} satisfies Record<string, IUniform>;

const vertexShader = /* glsl */ `
  ${noiseGlsl}
  ${reefGlsl}
  attribute float occlusion;
  varying vec3 vReefWorld;
  varying float vReefOcclusion;
  void main() {
    vec2 reefSlope;
    float reefY = reefHeight(position.xz, reefSlope);
    csm_Position = vec3(position.x, reefY, position.z);
    csm_Normal = normalize(vec3(-reefSlope.x, 1.0, -reefSlope.y));
    vReefWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
    vReefOcclusion = occlusion;
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${reefGlsl}
  ${skyGlsl}
  uniform vec3 uReefWater;
  varying vec3 vReefWorld;
  varying float vReefOcclusion;
  float reefCanopy;
  void main() {
    {
      vec3 p = vReefWorld;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      float footprint = max(length(fwidth(p)), 1e-4);

      // Relief finer than the mesh: triplanar gradient noise, smooth at the largest scale and creased into sharp
      // fractures below it, faded where a pixel covers it; the slopes that fade out roughen the surface instead.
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
        float slope = depth / wavelength;
        lost += (1.0 - keep * keep) * 0.5 * slope * slope;
        if (keep > 0.0) {
          vec2 shift = vec2(5.3, 1.7) * float(i);
          vec3 a = gradientNoise(p.zy / wavelength + shift);
          vec3 b = gradientNoise(p.xz / wavelength + shift);
          vec3 c = gradientNoise(p.xy / wavelength + shift);
          if (i > 0) {
            a = vec3(abs(a.x) - 0.25, sign(a.x) * a.yz);
            b = vec3(abs(b.x) - 0.25, sign(b.x) * b.yz);
            c = vec3(abs(c.x) - 0.25, sign(c.x) * c.yz);
          }
          grain += keep * (weights.x * a.x + weights.y * b.x + weights.z * c.x);
          vec3 octave = keep * slope * (weights.x * vec3(0.0, a.z, a.y) + weights.y * vec3(b.y, 0.0, b.z) + weights.z * vec3(c.y, c.z, 0.0));
          if (i == 0) broad = octave;
          else relief += octave;
        }
        wavelength *= 0.33;
        depth *= 0.4;
      }

      // Tone: broad mottling, a shade per layer of the bedding, the grain, and dark joints and hollows.
      float mottle = 0.6 * gradientNoise(p.xz / 2.7 + 3.1).x + 0.4 * gradientNoise(p.xz / 7.9 - 1.3).x;
      float stratum = reefStratum(p) + 0.18 * gradientNoise(p.xz / 6.0 + 8.4).x;
      float layer = noiseGradient(vec2(floor(stratum + 0.5), 17.0)).x;
      float tone = 1.0 + 0.2 * mottle + 0.14 * layer + 0.25 * grain;
      // The joint's crack: a line a few centimetres wide, widened and faded where a pixel is wider.
      vec2 jointSlope;
      float jointOffset;
      float jointStrength;
      float groove = reefJoint(p.xz, jointSlope, jointOffset, jointStrength);
      float crackWidth2 = 0.0016 + 0.25 * footprint * footprint;
      float crack = jointStrength * sqrt(0.0016 / crackWidth2) * exp(-jointOffset * jointOffset / crackWidth2);
      float hollow = 1.0 - smoothstep(0.5, 0.95, vReefOcclusion);
      tone *= (1.0 - 0.8 * crack) * (1.0 - 0.25 * groove) * (1.0 - 0.4 * hollow);

      // Wet: below the line the tide left, drying in patches from the top, and within the swell's reach; cracks and
      // hollows hold water longer, and it stands on flat ledges a while.
      float edge = 0.3 * gradientNoise(p.xz * 0.45 + 2.0).x + 0.12 * gradientNoise(p.xz * 1.7 - 4.0).x;
      float held = 0.5 * crack + 0.4 * hollow;
      float fresh = 1.0 - smoothstep(uReefWater.y - 0.8, uReefWater.y, p.y + edge - held);
      float swell = 1.0 - smoothstep(uReefWater.x, uReefWater.x + uReefWater.z, p.y + 0.5 * edge);
      float wet = max(fresh, swell);
      float pool = wet * smoothstep(0.988, 0.998, n.y) * smoothstep(-0.1, 0.25, gradientNoise(p.xz * 0.6 + 7.7).x);
      float intertidal = 1.0 - smoothstep(${float(highWater - 0.4)}, ${float(highWater + 0.2)}, p.y + edge);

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
      float weed = 1.0 - smoothstep(weedLine - 0.08, weedLine + 0.05, p.y);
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
      reefCanopy = weed * (0.92 - 0.4 * smoothstep(0.15, 0.55, clump));

      vec3 albedo = diffuse * tone;
      albedo *= mix(1.0, 0.6, intertidal);
      albedo *= mix(1.0, mix(0.58, 0.38, film), wet);
      albedo = mix(albedo, weedAlbedo, weed);
      float surfaceRoughness = mix(0.86, 0.74, intertidal);
      surfaceRoughness = mix(surfaceRoughness, mix(0.62, 0.3, film), wet);
      surfaceRoughness = mix(surfaceRoughness, mix(0.6, mix(0.28, 0.36, film), wet), weed);
      surfaceRoughness = mix(surfaceRoughness, 0.05, pool);
      // Relief too fine for the pixel widens the highlight (GGX: alpha squared grows by twice the slope variance).
      float alpha = surfaceRoughness * surfaceRoughness;
      surfaceRoughness = sqrt(sqrt(alpha * alpha + 2.0 * lost * (1.0 - pool)));

      vec3 bumped = normalize(n - (relief - dot(relief, n) * n));
      bumped = normalize(mix(bumped, vec3(0.0, 1.0, 0.0), pool));

      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = surfaceRoughness;
      csm_FragNormal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
    }
  }
`;

/**
 * The sky and the sea around light the rock (irradiance and reflections from skyGlsl, less what its own ridges
 * hide), and the height fog stands between it and the eye before tone mapping, as for the sea and the sky.
 */
const patchMap = {
  "*": {
    "#include <lights_fragment_maps>": {
      type: "fs",
      value: /* glsl */ `
        #include <lights_fragment_maps>
        {
          vec3 skyNormal = inverseTransformDirection(geometryNormal, viewMatrix);
          vec3 skyMirror = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
          float skyOpen = vReefOcclusion;
          iblIrradiance += skyIrradiance(skyNormal) * skyOpen;
          float nDotV = saturate(dot(geometryNormal, geometryViewDir));
          float specularOpen = saturate(pow(nDotV + skyOpen, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + skyOpen);
          radiance += skySpecular(skyMirror, skyNormal, material.roughness) * specularOpen * (1.0 - reefCanopy);
          reflectedLight.directSpecular *= 1.0 - reefCanopy;
        }
      `,
    },
    "#include <opaque_fragment>": {
      type: "fs",
      value: /* glsl */ `
        #include <opaque_fragment>
        gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vReefWorld);
      `,
    },
  },
} satisfies CSMPatchMap;

/**
 * Wet granite: palette granite with grain, darker and glossier below high water and where the tide has just left,
 * under a band of weed below mean sea level.
 */
class ReefMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { ...atmosphere, ...reef },
      patchMap,
      color: palette.granite,
      roughness: 0.84,
      metalness: 0,
      dithering: true,
    });
  }
}

extend({ ReefMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    reefMaterial: ThreeElement<typeof ReefMaterial>;
  }
}

/** The Anvil: the reef's height field as rock, wet where the tide has just been. */
export function Reef() {
  const [geometry] = useState(createReefMesh);

  useFrame(() => {
    const position = store.story.position;
    reef.uReefWater.value.set(tideHeight(store.tide), wetLine(position), splash * seaState(position));
  });

  return (
    <mesh geometry={geometry}>
      <reefMaterial />
    </mesh>
  );
}
