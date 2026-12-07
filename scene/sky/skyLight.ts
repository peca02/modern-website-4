import type { CSMPatchMap } from "three-custom-shader-material/vanilla";

/**
 * Patches a three-custom-shader-material standard material so the computed sky and sea light it (irradiance and
 * reflections from skyGlsl), the sun reaches it as far as `sunlit` lets it through (the contact shading of
 * scene/sunShadow.ts) and the height fog stands between it and the eye before tone mapping. `world` names the
 * fragment shader's world position. The shader must include noiseGlsl and skyGlsl.
 */
export function skyPatchMap(world: string, sunlit = "1.0"): CSMPatchMap {
  return {
    "*": {
      "#include <lights_fragment_maps>": {
        type: "fs",
        value: /* glsl */ `
          #include <lights_fragment_maps>
          {
            float sunlit = ${sunlit};
            reflectedLight.directDiffuse *= sunlit;
            reflectedLight.directSpecular *= sunlit;
            vec3 skyNormal = inverseTransformDirection(geometryNormal, viewMatrix);
            vec3 skyMirror = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
            iblIrradiance += skyIrradiance(skyNormal);
            radiance += skySpecular(skyMirror, skyNormal, material.roughness);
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
