"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, ShaderMaterial, Vector3, type Mesh } from "three";
import { seaLights } from "@/lib/light";
import { float } from "@/lib/lighthouse/glsl";
import { chainExpandGlsl } from "@/scene/chain";
import { lampColour } from "@/scene/lantern/lampLight";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { drawnAt, seaLightLook, seaLightRadiance, seaLightUniforms, updateSeaLights } from "@/scene/ship/seaLightLook";
import { atmosphere } from "@/scene/sky/atmosphere";

/** One quad a light, its corners in units of the quad's reach; the vertex shader places it and gives it its size on screen. */
function createQuads(): BufferGeometry {
  const corners: number[] = [];
  const lights: number[] = [];
  const index: number[] = [];
  seaLights.forEach((_, k) => {
    corners.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0);
    lights.push(k, k, k, k);
    index.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k, 4 * k + 2, 4 * k + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(corners, 3));
  geometry.setAttribute("aLight", new Float32BufferAttribute(lights, 1));
  geometry.setIndex(index);
  return geometry;
}

/**
 * A point of light over the horizon: a core that displays as lamp and a glare round it, by straight alpha over the scene.
 * The chain's buffer blends it in compressed radiance (scene/chain.ts); the canvas holds what the tone mapping displayed,
 * where the same share of the lamp's colour reads grey, so there each pixel takes the colour and the cover that show over
 * the horizon what the chain would.
 */
class SeaLightMaterial extends ShaderMaterial {
  /** Half the quad's size in clip space (x, y) and the core's Gaussian width in CSS pixels over the quad's reach. */
  readonly size: Vector3;

  constructor() {
    const size = new Vector3(0, 0, 1);
    super({
      uniforms: { ...seaLightUniforms, uSize: { value: size }, uHorizon: atmosphere.uHorizon },
      vertexShader: /* glsl */ `
        uniform vec4 uSeaLights[${seaLights.length}];
        uniform vec3 uSize;
        attribute float aLight;
        varying vec2 vCorner;
        varying float vLevel;
        void main() {
          vec4 light = uSeaLights[int(aLight + 0.5)];
          vCorner = position.xy;
          vLevel = light.w;
          vec4 clip = projectionMatrix * viewMatrix * vec4(cameraPosition + ${float(drawnAt)} * normalize(light.xyz - cameraPosition), 1.0);
          clip.xy += position.xy * uSize.xy * clip.w;
          gl_Position = light.w > 0.0 ? clip : vec4(0.0, 0.0, 2.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${chainExpandGlsl}
        uniform vec3 uSize;
        uniform vec3 uHorizon;
        varying vec2 vCorner;
        varying float vLevel;
        float brightest(vec3 colour) {
          return max(colour.r, max(colour.g, colour.b));
        }
        void main() {
          float r = length(vCorner);
          if (r >= 1.0) discard;
          float core = min(1.0, 1.6 * exp(-0.5 * r * r / (uSize.z * uSize.z)));
          float g = r * ${float(seaLightLook.reach / seaLightLook.glare)};
          float glare = ${float(seaLightLook.glareShare)} / (1.0 + g * g) * (1.0 - smoothstep(0.5, 1.0, r));
          float alpha = core + (1.0 - core) * glare;
          if (alpha < 0.001) discard;
          // The glare keeps the lamp's own hue: at the core's radiance, which the tone mapping pales, it would turn orange.
          vec3 radiance = mix(vec3(${lampColour.map(float).join(", ")}), vec3(${seaLightRadiance.map(float).join(", ")}), core / alpha);
          float cover = vLevel * alpha;
          #ifdef TONE_MAPPING
            vec3 blended = mix(uHorizon / (1.0 + brightest(uHorizon)), radiance / (1.0 + brightest(radiance)), cover);
            vec3 shown = linearToOutputTexel(vec4(toneMapping(chainExpand(blended)), 1.0)).rgb;
            vec3 horizon = linearToOutputTexel(vec4(toneMapping(uHorizon), 1.0)).rgb;
            float over = max(max(cover, brightest((shown - horizon) / (1.0 - horizon))), 1e-4);
            gl_FragColor = vec4(horizon + (shown - horizon) / over, over);
          #else
            gl_FragColor = vec4(radiance, cover);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          #endif
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.size = size;
  }
}

extend({ SeaLightMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    seaLightMaterial: ThreeElement<typeof SeaLightMaterial>;
  }
}

/** The three lights on Landfall's horizon, mounted from the start and drawn while the eye stands far out at sea. */
export function SeaLights() {
  const [geometry] = useState(createQuads);
  const mesh = useRef<Mesh>(null);
  const material = useRef<SeaLightMaterial>(null);

  useFrame((state) => {
    const shown = updateSeaLights(state.camera.position);
    if (mesh.current) mesh.current.visible = shown;
    if (!shown || !material.current) return;
    const { width, height } = state.size;
    const scale = Math.max(Math.min(height, width * 1.6) / seaLightLook.screen, 0.75);
    const reach = seaLightLook.reach * scale;
    // A core narrower than a device pixel would shimmer between pixels as the ship moves.
    const core = Math.max(seaLightLook.core * scale, 0.7 / state.gl.getPixelRatio());
    material.current.size.set((2 * reach) / width, (2 * reach) / height, core / reach);
  });

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={glassRenderOrder.glazing + 4}>
      <seaLightMaterial ref={material} />
    </mesh>
  );
}
