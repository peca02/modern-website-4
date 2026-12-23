"use client";

import { useRef, useState } from "react";
import { extend, useFrame, useThree, type ThreeElement } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, ShaderMaterial, Vector2, type IUniform, type Points } from "three";
import { shipWay } from "@/lib/beats";
import { shipSpeedAt } from "@/lib/build";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { shipHull } from "@/lib/lighthouse/ship";
import { tiers } from "@/lib/quality";
import { generator } from "@/lib/random";
import { store } from "@/lib/store";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { shipFrame, shownWithin } from "@/scene/ship/Ship";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";

/**
 * The spray Landfall's ship throws off her port bow as she makes way (docs/ART_DIRECTION.md, Signature moments 6):
 * stateless particles, each thrown up again and again from the bow wave, a function of the seconds she has been under
 * way (store.interaction.shipUnderWay). Once thrown a drop is left behind by the ship, so in her frame it flies aft
 * past the rail. It comes in bursts, as the bow meets the swell. The tier sets how many; none with reduced motion.
 */
const particleCount = 1400;

const sprayUniforms = {
  uWay: { value: 0 },
  uSpeed: { value: 0 },
  uBufferHeight: { value: 1 },
} satisfies Record<string, IUniform>;

/** Four random numbers a particle. */
function createSpray(): BufferGeometry {
  const random = generator(11);
  const seeds = Float32Array.from({ length: particleCount * 4 }, random);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(particleCount * 3), 3));
  geometry.setAttribute("aSeed", new Float32BufferAttribute(seeds, 4));
  return geometry;
}

class SprayMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { ...atmosphere, ...sprayUniforms, uShipFrame: { value: shipFrame } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uWay;
        uniform float uSpeed;
        uniform float uBufferHeight;
        uniform mat4 uShipFrame;
        varying float vAlpha;
        varying vec3 vWorld;
        void main() {
          float life = 1.1 + 0.6 * aSeed.y;
          float turns = uWay / life + aSeed.x;
          float age = fract(turns) * life;
          float born = uWay - age;
          float throwing = clamp(born / ${float(shipWay.gather)}, 0.0, 1.0) * clamp(1.0 - (born - ${float(shipWay.gather + shipWay.sail)}) / ${float(shipWay.rest)}, 0.0, 1.0);
          // A new throw every life, and more of it while the bow falls into the swell.
          float other = fract(aSeed.z + 0.618034 * floor(turns));
          float burst = 0.35 + 0.65 * smoothstep(-0.2, 0.7, sin(born * 3.4));
          // From the bow wave, up and out to port.
          float aft = 5.0 * other;
          vec3 at = vec3(-1.6 - 0.75 * aft - 1.5 * aSeed.w, 1.2, ${float(-shipHull.stem)} + aft);
          vec3 speed = vec3(-2.6 - 3.2 * aSeed.y, 5.2 + 4.2 * aSeed.z * burst, 0.5) * (0.4 + 0.6 * throwing);
          at += speed * age - vec3(0.0, 4.9, 0.0) * age * age;
          at.z += uSpeed * ${float(shipWay.speed)} * age;
          vec4 world = uShipFrame * vec4(at, 1.0);
          float size = 0.01 + 0.026 * aSeed.w * aSeed.w;
          float fade = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.55 * life, life, age));
          vAlpha = born > 0.0 ? 0.85 * throwing * burst * fade : 0.0;
          vec4 view = viewMatrix * world;
          // A drop that would come at the eye itself goes before it fills the frame.
          vAlpha *= smoothstep(1.5, 4.0, -view.z);
          // And all of them as the eye leaves her over the bow.
          vAlpha *= 1.0 - smoothstep(0.5, 6.0, -dot(cameraPosition - uShipFrame[3].xyz, uShipFrame[2].xyz));
          gl_Position = projectionMatrix * view;
          gl_PointSize = vAlpha > 0.0 ? size * projectionMatrix[1][1] * 0.5 * uBufferHeight / max(-view.z, 0.1) : 0.0;
          vWorld = world.xyz;
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${noiseGlsl}
        ${skyGlsl}
        varying float vAlpha;
        varying vec3 vWorld;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(c, c);
          if (r2 >= 1.0 || vAlpha <= 0.0) discard;
          vec3 light = 0.75 * (mix(uHorizon, uZenith, 0.35) + uSunLight * 0.6 * RECIPROCAL_PI);
          gl_FragColor = vec4(applyFog(light, vWorld), vAlpha * (1.0 - r2));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  }
}

extend({ SprayMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    sprayMaterial: ThreeElement<typeof SprayMaterial>;
  }
}

/** Mounted from the start, so its program compiles with the rest, and drawn only while the ship is under way. */
export function Spray() {
  const [geometry] = useState(createSpray);
  const points = useRef<Points>(null);
  const size = useRef(new Vector2());
  const gl = useThree((state) => state.gl);

  useFrame((state) => {
    const spray = points.current;
    if (!spray) return;
    const way = store.interaction.shipUnderWay;
    const speed = shipSpeedAt(way);
    const count = Math.round(particleCount * tiers[store.tier].particles);
    const [x = 0, , z = 0] = shipFrame.elements.slice(12, 15);
    const near = Math.hypot(state.camera.position.x - x, state.camera.position.z - z) < shownWithin;
    spray.visible = store.motion === "full" && speed > 0 && count > 0 && near;
    if (!spray.visible) return;
    spray.geometry.setDrawRange(0, count);
    sprayUniforms.uWay.value = way;
    sprayUniforms.uSpeed.value = speed;
    sprayUniforms.uBufferHeight.value = gl.getDrawingBufferSize(size.current).y;
  });

  return (
    <points ref={points} geometry={geometry} frustumCulled={false} renderOrder={glassRenderOrder.glazing + 5}>
      <sprayMaterial />
    </points>
  );
}
