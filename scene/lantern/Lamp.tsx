"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, ShaderMaterial, type Mesh } from "three";
import { lamp } from "@/lib/lighthouse/lantern";
import { store } from "@/lib/store";
import { flameGlsl, lampLit, lampUniforms, updateLamp } from "@/scene/lantern/lampLight";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { addSphere, ShapeWriter } from "@/scene/tower/shapeGeometry";

/**
 * The flame's shape: a ball round the focus a little larger than the flame, so its polygons hold the flame's edge,
 * which the shader draws from the line of sight's distance to the focus (scene/lantern/lampLight.ts flameSeen), as the
 * lens's rings meet it.
 */
function createFlame(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const writer = new ShapeWriter((p, n) => {
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
  });
  addSphere(writer, { kind: "sphere", centre: lamp.focus, radius: lamp.flame.radius * 1.04 });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

/** The flame seen through the chimney: whole in its core, which displays as lamp, and fading at its edge. */
class FlameMaterial extends ShaderMaterial {
  constructor() {
    super({
      uniforms: { uLampFlame: lampUniforms.uLampFlame },
      vertexShader: /* glsl */ `
        varying vec3 vFlameWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vFlameWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${flameGlsl}
        varying vec3 vFlameWorld;
        void main() {
          vec3 view = normalize(vFlameWorld - cameraPosition);
          vec3 o = cameraPosition - lampFocus;
          vec3 radiance;
          float alpha = flameSeen(length(o - dot(o, view) * view), radiance);
          if (alpha <= 0.0) discard;
          gl_FragColor = vec4(radiance, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  }
}

extend({ FlameMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    flameMaterial: ThreeElement<typeof FlameMaterial>;
  }
}

/**
 * The lamp's flame at the focus, catching once the clockwork is wound a third and dying away below it (store.lamp, which
 * the Director advances on the scene clock; scene/lantern/lampLight.ts, whose uniforms this sets every frame for every
 * material that takes its light, the glass included). Mounted from the start, so its program is compiled with the rest,
 * and hidden while the lamp is dark. It draws after the copy behind the lens (High), before the panels, which cover it
 * from every side but meet it by their own trace.
 */
export function Lamp() {
  const [geometry] = useState(createFlame);
  const mesh = useRef<Mesh>(null);

  useFrame(() => {
    updateLamp(store.lamp.level);
    if (mesh.current) mesh.current.visible = lampLit();
  });

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={glassRenderOrder.flame}>
      <flameMaterial />
    </mesh>
  );
}
