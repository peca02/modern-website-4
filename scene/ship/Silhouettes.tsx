"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, ShaderMaterial, Vector2, type Mesh } from "three";
import { tide } from "@/lib/beats";
import { seaLights } from "@/lib/light";
import { float, vec2Array } from "@/lib/lighthouse/glsl";
import { cornice, corniceRadius, domeSpring, gallery, lamp, lantern } from "@/lib/lighthouse/lantern";
import { shipStation } from "@/lib/lighthouse/ship";
import { tideHeight } from "@/lib/lighthouse/tide";
import { baseLevel, towerRadius } from "@/lib/lighthouse/tower";
import { store } from "@/lib/store";
import { smoothstep } from "@/lib/track";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { drawnAt, othersShare, seaLightLook } from "@/scene/ship/seaLightLook";
import { atmosphere } from "@/scene/sky/atmosphere";

/**
 * The outside of the Anvil's tower from the lighthouse model, from the foot up: its half-width in metres at each height.
 * Two points at one height are a step: the gallery's floor and the lantern's eaves.
 */
function towerOutline(): readonly (readonly [halfWidth: number, y: number])[] {
  const shaft = 8;
  const steps = (count: number) => Array.from({ length: count }, (_, k) => k / count);
  const fascia = cornice.top - cornice.fascia;
  const { dome, ventilator } = lantern;
  const crown = domeSpring + dome.height;
  const ball = crown + ventilator.neckHeight + ventilator.ball;
  return [
    // Closer together toward the foot, where the profile flares.
    ...steps(shaft).map((t) => baseLevel + (cornice.bottom - baseLevel) * t * t).map((y) => [towerRadius(y), y] as const),
    ...[cornice.bottom, (cornice.bottom + fascia) / 2, fascia, cornice.top].map((y) => [corniceRadius(y), y] as const),
    [lantern.glazing, gallery.floor],
    [lantern.glazing, lantern.head],
    ...steps(5).map((t) => [dome.radius * Math.cos((t * Math.PI) / 2), domeSpring + dome.height * Math.sin((t * Math.PI) / 2)] as const),
    [ventilator.neck, crown],
    [ventilator.ball, ball],
    [0, ball + ventilator.ball + ventilator.finial],
  ];
}

/**
 * One flat outline a light, in one geometry: x across the line of sight in metres, y the height, z the light's index. Each
 * is scaled about the lamp's height by its light's distance from the ship over Holdfast's, so from the rail all three look alike.
 */
function createOutlines(): BufferGeometry {
  const outline = towerOutline();
  const position: number[] = [];
  const index: number[] = [];
  seaLights.forEach((light, k) => {
    const [x, y, z] = light.position;
    const scale = Math.hypot(x - shipStation.x, z - shipStation.z) / shipStation.distance;
    const first = position.length / 3;
    outline.forEach(([halfWidth, height], row) => {
      const at = y + (height - lamp.focus[1]) * scale;
      position.push(-halfWidth * scale, at, k, halfWidth * scale, at, k);
      if (row === 0) return;
      const below = first + 2 * (row - 1);
      index.push(below, below + 1, below + 3, below, below + 3, below + 2);
    });
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

/** A tower as one dark shape in the haze: the horizon's colour, a little darker, laid over what stands behind it by its share. */
class SilhouetteMaterial extends ShaderMaterial {
  /** How far the two others (x) and Holdfast's (y) show, 0 to 1. */
  readonly shares = { value: new Vector2() };
  /** Still water's height, which cuts their foot. */
  readonly still = { value: 0 };
  /** Metres from the eye at which they are drawn on the line of sight. */
  readonly distance = { value: drawnAt };

  constructor() {
    super({
      vertexShader: /* glsl */ `
        ${vec2Array("places", seaLights.map(({ position: [x, , z] }) => [x, z]))}
        uniform float uStill;
        uniform float uDistance;
        uniform vec2 uShares;
        varying float vShare;
        void main() {
          vShare = position.z < ${float(seaLights.length - 1.5)} ? uShares.x : uShares.y;
          vec2 place = places[int(position.z + 0.5)];
          vec2 sight = normalize(place - cameraPosition.xz);
          vec2 ground = place + vec2(-sight.y, sight.x) * position.x;
          vec3 point = vec3(ground.x, max(position.y, uStill), ground.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + uDistance * normalize(point - cameraPosition), 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        uniform vec3 uHorizon;
        varying float vShare;
        void main() {
          gl_FragColor = vec4(uHorizon * ${float(1 - seaLightLook.silhouette)}, vShare);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.uniforms = { uHorizon: atmosphere.uHorizon, uShares: this.shares, uStill: this.still, uDistance: this.distance };
  }
}

extend({ SilhouetteMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    silhouetteMaterial: ThreeElement<typeof SilhouetteMaterial>;
  }
}

/**
 * While the eye is this near the tower, in metres, the two others pass behind it: they are drawn just beyond it, before
 * its glass, the dust and the beams. The eye is still so high then that no sea on the line of sight cuts them. Farther
 * out, nothing stands before them but the ship.
 */
const behindWithin = 1700;
const behindOrder = 2;
const overOrder = glassRenderOrder.glazing + 3;

/**
 * A tower under each of the three lights on Landfall's horizon (docs/ART_DIRECTION.md, Signature moments 6), mounted from
 * the start. Holdfast's stands over the real tower, in its place and size, and for it once that is no longer drawn
 * (scene/Works.tsx). They are drawn like the lights, near the eye on the line of sight, since at 4 km the depth buffer
 * cannot sort them against the sea or the real tower.
 */
export function Silhouettes() {
  const [geometry] = useState(createOutlines);
  const mesh = useRef<Mesh>(null);
  const material = useRef<SilhouetteMaterial>(null);

  useFrame((state) => {
    const eye = state.camera.position;
    const fromTower = Math.hypot(eye.x, eye.z);
    const others = othersShare(eye, store.story.position);
    const [from, to] = seaLightLook.holdfast;
    const behind = fromTower < behindWithin;
    if (mesh.current) {
      mesh.current.visible = others > 0;
      mesh.current.renderOrder = behind ? behindOrder : overOrder;
    }
    if (!material.current) return;
    material.current.shares.value.set(others, smoothstep(from, to, fromTower));
    material.current.still.value = tideHeight(tide(store.story.position));
    material.current.distance.value = behind ? fromTower + 20 : drawnAt;
  });

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={overOrder}>
      <silhouetteMaterial ref={material} />
    </mesh>
  );
}
