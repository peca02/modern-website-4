"use client";

import { extend, type ThreeElement } from "@react-three/fiber";
import { BackSide, ShaderMaterial } from "three";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { drawAfterTower } from "@/scene/drawOrder";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { starsGlsl } from "@/scene/sky/stars";

/** Cloud octaves in the sky dome; reflections use fewer. */
const skyOctaves = 5;

/**
 * The analytic sky on a dome that travels with the camera, drawn first and behind everything, seen through the fog; at
 * night with the moon's disc and halo (scene/sky/atmosphere.ts) and the stars behind the clouds.
 */
class SkyMaterial extends ShaderMaterial {
  /** `last` (?order=front, lib/perf.ts): drawn after the scene, on the far plane, where the depth test leaves it. */
  constructor(last: boolean) {
    super({
      uniforms: { ...atmosphere },
      vertexShader: /* glsl */ `
        varying vec3 vDirection;
        void main() {
          vDirection = position;
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 1000.0, 1.0);
          ${last ? "gl_Position.z = gl_Position.w;" : ""}
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${noiseGlsl}
        ${skyGlsl}
        ${starsGlsl}
        #include <dithering_pars_fragment>
        varying vec3 vDirection;
        void main() {
          vec3 direction = normalize(vDirection);
          float footprint = length(fwidth(direction)) * 0.7071;
          vec3 colour = skyRadianceWith(direction, ${skyOctaves}, skyStars(direction, footprint));
          colour = mix(skyHorizon(direction), colour, exp(-fogDepth(direction, -1.0)));
          gl_FragColor = vec4(colour, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <dithering_fragment>
        }
      `,
      side: BackSide,
      depthTest: last,
      depthWrite: false,
      dithering: true,
    });
  }
}

extend({ SkyMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    skyMaterial: ThreeElement<typeof SkyMaterial>;
  }
}

export function Sky() {
  const order = drawAfterTower("sky");
  return (
    <mesh renderOrder={order} frustumCulled={false}>
      <sphereGeometry args={[1, 64, 32]} />
      <skyMaterial args={[order > 0]} />
    </mesh>
  );
}
