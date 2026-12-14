import type { CSMPatchMap } from "three-custom-shader-material/vanilla";
import { handLampFragmentGlsl, handLampParsGlsl } from "@/scene/handLamp";

/**
 * Patches a three-custom-shader-material standard material so the computed sky and sea light it (irradiance and
 * reflections from skyGlsl, less what the surroundings hide: `occlusion`, plus what they give back: `bounce`, an
 * irradiance), the sun reaches it as far as `sunlit` lets it through (the contact shading of scene/sunShadow.ts), the
 * keeper's hand lamp lights it whatever `sunlit` says (scene/handLamp.ts; the material takes handLampUniforms) and
 * the height fog stands between it and the eye before tone mapping. `world` names the fragment shader's world
 * position. The shader must include noiseGlsl and skyGlsl.
 */
export function skyPatchMap(world: string, sunlit = "1.0", occlusion = "1.0", bounce = "vec3(0.0)"): CSMPatchMap {
  return {
    "*": {
      "#include <lights_pars_begin>": {
        type: "fs",
        value: /* glsl */ `
          #include <lights_pars_begin>
          ${handLampParsGlsl}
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
            ${handLampFragmentGlsl}
            vec3 skyNormal = inverseTransformDirection(geometryNormal, viewMatrix);
            vec3 skyMirror = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
            float skyOpen = ${occlusion};
            iblIrradiance += skyIrradiance(skyNormal) * skyOpen + ${bounce};
            float nDotV = saturate(dot(geometryNormal, geometryViewDir));
            float specularOpen = saturate(pow(nDotV + skyOpen, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + skyOpen);
            radiance += skySpecular(skyMirror, skyNormal, material.roughness) * specularOpen;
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
