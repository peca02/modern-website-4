"use client";

import { useState, useRef } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { ShaderMaterial, Vector2 } from "three";
import { seaState } from "@/lib/beats";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { reefGlsl } from "@/lib/lighthouse/reef";
import { seaGlsl, stormBearing, stormPhases, stormWaveCount, waveCount, wavePhases } from "@/lib/lighthouse/sea";
import { tideHeight } from "@/lib/lighthouse/tide";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { createStorm, stormAt } from "@/scene/direction";
import { drawOrder } from "@/scene/drawOrder";
import { createSeaGrid, gridGrowth } from "@/scene/sea/seaGrid";
import { sectionClosedGlsl, sectionUniforms } from "@/scene/section";
import { seaLightUniforms, seaLightsGlsl } from "@/scene/ship/seaLightLook";
import { wakeGlsl, wakeUniforms } from "@/scene/ship/wake";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { breakUniforms, breakWashGlsl } from "@/scene/storm/breaks";
import { waveTime } from "@/scene/storm/waves";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";

/** The grid follows the camera in steps of this many metres, so it does not swim under it. */
const gridStep = 2;

class SeaMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: {
        ...atmosphere,
        uSeaPhase: { value: new Float32Array(waveCount) },
        uSeaWaves: { value: waveCount },
        uSeaAmplitude: { value: 1 },
        uStormSea: { value: 0 },
        uStormFoam: { value: 0 },
        uStormPhase: { value: new Float32Array(stormWaveCount) },
        uSeaLevel: { value: 0 },
        uGridCentre: { value: new Vector2() },
        uTime: { value: 0 },
        ...sectionUniforms,
        ...seaLightUniforms,
        ...wakeUniforms,
        ...breakUniforms,
      },
      vertexShader: /* glsl */ `
        ${seaGlsl}
        uniform float uSeaLevel;
        uniform vec2 uGridCentre;
        varying vec3 vWorld;
        varying vec2 vGrid;
        varying float vCrest;
        void main() {
          vec2 p = position.xz + uGridCentre;
          // A cell is as wide as the arc between spokes at its radius.
          float cell = max(length(position.xz), 0.8) * ${(gridGrowth - 1).toFixed(6)};
          vec3 offset = seaOffset(p, cell);
          vWorld = vec3(p.x + offset.x, uSeaLevel + offset.y, p.y + offset.z);
          vGrid = p;
          vCrest = offset.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${noiseGlsl}
        ${seaGlsl}
        ${reefGlsl}
        ${skyGlsl}
        #include <dithering_pars_fragment>
        uniform float uSeaLevel;
        varying vec3 vWorld;
        varying vec2 vGrid;
        varying float vCrest;

        uniform float uTime;
        uniform float uStormFoam;
        uniform vec3 uSection;
        ${sectionClosedGlsl}
        ${screenDoorGlsl}
        ${seaLightsGlsl}
        ${wakeGlsl}
        ${breakWashGlsl}

        // Ripples too small for the waves: slope only, never height, faded where a pixel covers them.
        vec2 ripples(vec2 p, float footprint, inout float slopeVariance) {
          vec2 slope = vec2(0.0);
          float wavelength = 1.3;
          // The storm's wind roughens the water.
          float height = 0.03 * (1.0 + 1.6 * uStormSea);
          mat2 turn = mat2(0.6, -0.8, 0.8, 0.6);
          vec2 drift = vec2(0.9, 0.35);
          for (int i = 0; i < 4; i++) {
            float keep = 1.0 - smoothstep(0.12, 0.4, footprint / wavelength);
            vec3 n = gradientNoise(p / wavelength + drift * uTime / wavelength);
            vec2 s = height / wavelength * n.yz;
            slope += keep * s;
            slopeVariance += (1.0 - keep * keep) * 0.5 * dot(s, s);
            p = turn * p;
            drift = turn * drift * 0.8;
            wavelength *= 0.5;
            height *= 0.45;
          }
          return slope;
        }

        // White water: filaments and patches; as coverage grows the gaps close.
        float foam(vec2 p, float coverage) {
          vec2 q = p * 0.5 + vec2(0.06, -0.035) * uTime;
          float a = gradientNoise(q).x;
          float b = gradientNoise(q * 2.6 + 3.1).x * (1.0 - 0.8 * uSoftness.x);
          float lace = 1.0 - abs(a + 0.5 * b) * 2.4;
          float patches = smoothstep(-0.15, 0.4, gradientNoise(q * 0.55 - 9.2).x + 0.4 * b);
          float pattern = clamp(max(lace, patches), 0.0, 1.0);
          float spread = 0.15 * uSoftness.x;
          return smoothstep(1.0 - coverage - spread, 1.0 - coverage + 0.3 + spread, pattern) * coverage;
        }

        // The storm's white water at a grid point: its cover (x), how thick it lies (y, its brightness) and the air beaten
        // into the water under it (z). The wind runs toward the storm's bearing and draws the foam out in threads down it;
        // thin foam is a grey veil, thick foam white, torn into lace near the eye, with dark water between. cover is what
        // the crests and the reef already make, crest the height over still water, still the depth of still water and depth
        // the water's own now: the great waves break over the reef, churn round the tower, drain white off the rock and leave
        // the water behind it white (breakWash).
        vec3 stormFoam(vec2 p, float footprint, float cover, float crest, float still, float depth) {
          const vec2 wind = vec2(${float(Math.sin(stormBearing))}, ${float(-Math.cos(stormBearing))});
          vec2 q = vec2(dot(p, wind), dot(p, vec2(-wind.y, wind.x)));
          float broad = gradientNoise(vec2(q.x * 0.016, q.y * 0.05) + 2.3).x;
          float thread = gradientNoise(vec2(q.x * 0.07, q.y * 0.42 + 3.0 * broad) - 5.1).x;
          float fineKeep = 1.0 - smoothstep(0.2, 0.8, footprint);
          float laceKeep = 1.0 - smoothstep(0.06, 0.3, footprint);
          float fine = fineKeep > 0.0 ? fineKeep * gradientNoise(vec2(q.x * 0.6, q.y * 1.5 + 1.2 * thread) + 7.7).x : 0.0;
          float lace = laceKeep > 0.0 ? laceKeep * (0.22 - abs(gradientNoise(vec2(q.x * 1.6, q.y * 2.7) + 0.7 * fine - 3.3).x)) : 0.0;
          float keep = 1.0 - smoothstep(0.8, 2.4, footprint);
          float surf = (1.0 - smoothstep(3.0, 11.0, still)) * smoothstep(-2.0, 5.0, crest);
          float churned = 1.0 - smoothstep(8.0, 30.0, length(p) + 14.0 * broad);
          float wash = 1.0 - smoothstep(0.5, 5.0, depth);
          float tops = smoothstep(1.5, 6.0, crest);
          cover = clamp(0.28 + 0.55 * broad + 0.3 * tops + 0.5 * max(max(surf, churned), wash) + 0.45 * cover + 0.75 * breakWash(p), 0.0, 1.0);
          float pattern = 0.5 + keep * (0.75 * thread + 0.5 * fine + 0.7 * lace);
          float white = smoothstep(1.0 - cover, 1.45 - cover, pattern);
          float air = cover * smoothstep(-0.5, 0.5, thread + 0.5 * fine);
          return vec3(white, 0.25 + 0.75 * smoothstep(0.35, 0.95, pattern), air);
        }

        void main() {
          // Drawn soft behind a near part (uSoftness), a pixel covers more of the sea, so the short waves fade.
          float footprint = max(length(fwidth(vGrid)), 1e-3) * (1.0 + uSoftness.y);
          float jacobian;
          float slopeVariance;
          vec3 normal = seaNormal(vGrid, footprint, jacobian, slopeVariance);
          vec2 slope = ripples(vGrid, footprint, slopeVariance);
          normal = normalize(normal - vec3(slope.x, 0.0, slope.y));
          vec3 toEye = cameraPosition - vWorld;
          float distance = length(toEye);
          vec3 view = toEye / distance;
          float nDotV = max(dot(normal, view), 1e-3);

          // Sky in the mirror, through Fresnel with the index of water.
          vec3 mirrored = reflect(-view, normal);
          float fresnel = 0.02 + 0.98 * pow(1.0 - nDotV, 5.0);
          // Drawn soft, the clouds are mirrored in level water: the waves would bend their edges into thin bright loops.
          vec3 cloudward = uSoftness.x > 0.0 ? reflect(-view, normalize(mix(normal, vec3(0.0, 1.0, 0.0), uSoftness.x))) : mirrored;
          vec3 reflected = skyRadiance(mirrored, cloudward, 2);

          // Light into the water body and back out: dark and blue-green in deep water, lighter over the reef.
          float lit = max(uSunDirection.y, 0.0);
          vec3 deep = vec3(0.010, 0.024, 0.028);
          // The storm beats air into the water, so its body is paler, and its steep faces take the light each their own way.
          if (uStormSea > 0.0) {
            lit = mix(lit, max(dot(normal, uSunDirection), 0.0), uStormSea);
            deep = mix(deep, vec3(0.032, 0.060, 0.071), uStormSea);
          }
          vec3 ambient = mix(uHorizon, uZenith, 0.45) + uSunLight * lit * ${(1 / Math.PI).toFixed(6)};
          // Where the section has cut the reef away, the water is open sea. The reef's hold fades in over a metre and
          // a half behind the plane: a pixel is shaded once at its centre, so near the cut its samples on the cut-away
          // side would take the reef's foam from a centre just behind the plane. As the tower closes at the end of Rooms
          // the hold returns over the cut-away reef with it.
          float depth = 50.0;
          // While the tower closes the sea holds the cut-away reef by the section's own dissolve, in the pixels where
          // the reef shows, so its shallow tint and foam return with the rock instead of only at the end.
          float held = smoothstep(uSection.z, uSection.z - 1.5, dot(vWorld.xz, uSection.xy));
          if (!screenDoorHidden(uSectionClosed)) held = 1.0;
          if (dot(vWorld.xz, vWorld.xz) < 6400.0 && held > 0.0) depth = mix(50.0, vWorld.y - reefHeight(vWorld.xz), held);
          float shallow = exp(-max(depth, 0.0) / 1.6);
          vec3 body = ambient * mix(deep, vec3(0.055, 0.085, 0.075), shallow);

          // The sun's glint, widened by the slopes too fine to draw.
          vec3 halfway = normalize(uSunDirection + view);
          float nDotL = max(dot(normal, uSunDirection), 0.0);
          float alpha2 = 0.0016 + 2.0 * slopeVariance;
          float nDotH = max(dot(normal, halfway), 0.0);
          float d = nDotH * nDotH * (alpha2 - 1.0) + 1.0;
          float k = sqrt(alpha2) * 0.5;
          float visibility = 0.25 / ((nDotL * (1.0 - k) + k) * (nDotV * (1.0 - k) + k));
          float sunFresnel = 0.02 + 0.98 * pow(1.0 - max(dot(view, halfway), 0.0), 5.0);
          vec3 glint = uSunLight * (alpha2 / (PI * d * d)) * visibility * sunFresnel * nDotL;

          vec3 colour = mix(body, reflected, fresnel) + glint;
          // Landfall's three lights on the swell under them.
          if (uSeaLightsShown > 0.0) colour += seaLightGlint(vWorld, normal, view, nDotV, alpha2);

          // Foam: where crests crowd together, where swell breaks over shallow still water, and along the waterline.
          float still = uSeaLevel - (depth < 49.0 ? vWorld.y - depth : -50.0);
          float crests = smoothstep(0.8, 0.5, jacobian) * 0.8;
          float breaking = smoothstep(2.4, 0.5, still) * smoothstep(0.05, 0.55, vCrest);
          float swash = smoothstep(0.45, 0.05, depth);
          float coverage = clamp(max(max(crests, breaking), swash), 0.0, 1.0);
          // The white water of Landfall's ship under way.
          if (uWake > 0.0) coverage = max(coverage, wakeFoam(vGrid));
          // The storm's foam takes this one's place, so the whole storm costs one lookup of noise more, near the eye alone.
          float white = uStormFoam < 1.0 ? foam(vGrid, coverage) * (1.0 - uStormFoam) : 0.0;
          vec3 thick = vec3(1.0);
          // The swell's foam is torn water, not a sheet: it opens into holes and threads, lies thin and blue-grey where it
          // spreads and thick only in heaps, and toward the section's cut it thins out unevenly instead of ending on it.
          if (white > 0.0) {
            float broad = gradientNoise(vGrid * 0.33 + vec2(0.05, 0.02) * uTime + 5.3).x;
            float tornKeep = 1.0 - smoothstep(0.25, 1.0, footprint);
            float fineKeep = 1.0 - smoothstep(0.08, 0.35, footprint);
            float torn = tornKeep > 0.0 ? tornKeep * gradientNoise(vGrid * vec2(1.1, 1.5) + 0.8 * broad - vec2(0.07, 0.04) * uTime).x : 0.0;
            float threads = fineKeep > 0.0 ? fineKeep * (0.2 - abs(gradientNoise(vGrid * vec2(3.1, 3.9) + 1.2 * torn).x)) : 0.0;
            float heap = 0.55 * broad + 0.6 * torn + 0.7 * threads;
            float open = uSectionClosed < 1.0 ? smoothstep(0.0, 4.0, uSection.z - dot(vWorld.xz, uSection.xy) + 5.0 * (broad + 0.5 * torn) - 0.5) : 1.0;
            open = mix(open, 1.0, uSectionClosed);
            white *= smoothstep(-0.28, 0.12, heap) * (0.55 + 0.45 * smoothstep(-0.1, 0.4, heap)) * open;
            thick = mix(vec3(0.42, 0.55, 0.61), vec3(0.92), smoothstep(-0.15, 0.45, heap));
          }
          if (uStormFoam > 0.0) {
            vec3 torn = stormFoam(vGrid, footprint, coverage, vCrest, still, depth);
            float share = uStormFoam * torn.x;
            // Thin foam lets the water's blue through.
            thick = mix(thick, mix(vec3(0.2, 0.31, 0.37), vec3(1.0), torn.y), share / max(white + share, 1e-4));
            white += share;
            colour += ambient * vec3(0.05, 0.085, 0.095) * (uStormFoam * torn.z * (1.0 - fresnel));
          }
          vec3 foamLight = 0.75 * (mix(uHorizon, uZenith, 0.35) + uSunLight * max(dot(normal, uSunDirection), 0.0) * ${(1 / Math.PI).toFixed(6)});
          colour = mix(colour, foamLight * thick, white);

          colour = applyFog(colour, vWorld);
          // Drawn soft, the far sea takes more haze, so the horizon behind a near part is no sharp line; the near sea
          // and everything standing in front keep the plain fog.
          float haze = fogDepth(-view, distance);
          colour = mix(skyHorizon(-view), colour, exp(-1.5 * uSoftness.x * haze * haze));
          // In Landfall the hazed sea stands a little darker than the sky, so the horizon shows and carries its towers.
          colour -= skyHorizon(-view) * (uFarSea * (1.0 - exp(-haze)));
          gl_FragColor = vec4(colour, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <dithering_fragment>
        }
      `,
      dithering: true,
    });
  }
}

extend({ SeaMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    seaMaterial: ThreeElement<typeof SeaMaterial>;
  }
}

/** The sea: Gerstner waves on a grid that follows the camera to the horizon, at the tide's level, and Holdfast's storm on it. */
export function Sea() {
  const [geometry] = useState(createSeaGrid);
  const material = useRef<SeaMaterial>(null);
  const weather = useRef(createStorm());

  useFrame((state) => {
    const uniforms = material.current?.uniforms;
    if (!uniforms) return;
    const { x, z } = state.camera.position;
    uniforms.uGridCentre.value.set(Math.round(x / gridStep) * gridStep, Math.round(z / gridStep) * gridStep);
    wavePhases(store.clock.time, uniforms.uSeaPhase.value);
    uniforms.uSeaWaves.value = tiers[store.tier].waves;
    const { position } = store.story;
    uniforms.uSeaAmplitude.value = seaState(position);
    const storm = stormAt(position, weather.current);
    uniforms.uStormSea.value = storm.sea;
    uniforms.uStormFoam.value = storm.foam;
    stormPhases(waveTime(), uniforms.uStormPhase.value);
    uniforms.uSeaLevel.value = tideHeight(store.tide);
    uniforms.uTime.value = store.clock.time;
  });

  return (
    <mesh geometry={geometry} renderOrder={drawOrder.sea} frustumCulled={false}>
      <seaMaterial ref={material} />
    </mesh>
  );
}
