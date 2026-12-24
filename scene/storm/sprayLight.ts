import { float } from "@/lib/lighthouse/glsl";

/**
 * sprayLight(p, shade): the light white water in the air or on the wall sends back at a point: the moon's and the sky's by
 * `shade` (0 in the shade of the rest, 1 square to the moon), as the sea's foam does, tinted by the night's blue where it
 * is shaded, and the lamp's where the point stands in a beam or near the lantern (in Holdfast, where the lens spills its
 * light: scene/lantern/beams.ts beamLook.below), held below the lit lens. Needs skyGlsl and beamsGlsl.
 */
export const sprayLightGlsl = /* glsl */ `
vec3 sprayLight(vec3 p, float shade) {
  vec3 light = 0.75 * (mix(uHorizon, uZenith, 0.35) * mix(0.7, 1.0, shade) + uSunLight * (0.8 * shade * ${float(1 / Math.PI)}));
  light *= mix(vec3(0.72, 0.86, 0.92), vec3(1.0, 1.03, 1.02), smoothstep(0.3, 0.9, shade));
  if (uBeamLight.y <= 0.0) return light;
  float lit = 0.0;
  for (int k = 0; k < 3; k++) {
    vec3 q = p - (beamFocus - beamApex * uBeamAxes[k]);
    float s = dot(q, uBeamAxes[k]);
    if (s < beamFrom) continue;
    float rho = sqrt(max(dot(q, q) - s * s, 0.0));
    lit += (1.0 - smoothstep(0.5, 1.1, rho / (s * beamTan))) * 0.55 / (1.0 + s / 60.0);
  }
  vec3 q = p - beamFocus;
  lit += 13.0 / (dot(q, q) + 14.0) * step(1e-6, uBeamBelow.x);
  return light + uBeamLight * min(lit, 0.6);
}
`;
