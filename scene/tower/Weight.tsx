"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, type IUniform, type Mesh } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { lanternArrival } from "@/lib/build";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { cableRadius, cableTop, lanternParts, weight, weightAt, weightHeight, weightProfile } from "@/lib/lighthouse/lantern";
import { store } from "@/lib/store";
import { clockworkWound } from "@/scene/clockwork";
import { handLampUniforms } from "@/scene/handLamp";
import { lampUniforms } from "@/scene/lantern/lampLight";
import { lanternLightGlsl, lanternLightUniforms } from "@/scene/lantern/lanternLight";
import { PartDepthMaterial, standing, uncut } from "@/scene/partDepth";
import { sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";
import { ironColour, ironGlsl, ironRoughness } from "@/scene/tower/iron";
import { addCylinder, addRevolved, ShapeWriter } from "@/scene/tower/shapeGeometry";
import { shaftLightGlsl, shaftLightUniforms } from "@/scene/tower/shaftLight";

/**
 * The clockwork's weight and its cable (lib/lighthouse/lantern.ts weight): the weight turned from its profile and the
 * cable from the drum down to its eye, one geometry built at the weight's rest. aHang is 1 where a vertex rises with
 * the weight (the weight and the cable's lower end) and 0 at the drum, so uLift (weightAt of the winding less the
 * rest, computed in JavaScript) raises the weight and stretches the cable over it. In the works' iron, lit like the
 * top's metal: inside the lantern through its glazing, below the deck as the shaft's iron. The section does not cut
 * it: it stands whole in the opened tube, as the top stands whole on the cut masonry.
 */

const weightUniforms = {
  uWeightLift: { value: 0 },
} satisfies Record<string, IUniform>;

/** Shown from the drum's arrival in Lantern and lens, when the closed tower hides the tube and the base plates the drum. */
const drumIndex = lanternParts.findIndex((part) => part.kind === "drum");
const shownFrom = lanternArrival[drumIndex]?.[1] ?? 0;

function createWeight(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const hang: number[] = [];
  const writer = (moves: (y: number) => number) =>
    new ShapeWriter((p, n) => {
      positions.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
      hang.push(moves(p.y));
    });
  const profile = weightProfile.map(([r, y]) => [r, weight.rest + y] as const);
  addRevolved(
    writer(() => 1),
    { kind: "revolved", profile, angles: [0, 2 * Math.PI] },
  );
  const eyeTop = weight.rest + weightHeight;
  addCylinder(
    writer((y) => (y < (eyeTop + cableTop) / 2 ? 1 : 0)),
    { kind: "cylinder", from: [0, eyeTop - 0.01, 0], to: [0, cableTop, 0], radius: cableRadius },
  );
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("aHang", new Float32BufferAttribute(hang, 1));
  geometry.computeBoundingSphere();
  return standing(geometry);
}

const vertexShader = /* glsl */ `
  attribute float aHang;
  uniform float uWeightLift;
  varying vec3 vWeightWorld;
  void main() {
    csm_Position = position + vec3(0.0, aHang * uWeightLift, 0.0);
    vWeightWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
  }
`;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${contactGlsl}
  ${shaftLightGlsl}
  ${lanternLightGlsl}
  ${ironGlsl}
  varying vec3 vWeightWorld;
  float weightSunlit;
  float weightOpen;
  vec3 weightFill;
  void main() {
    {
      vec3 p = vWeightWorld;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      weightOpen = topSkyOpen(p, n);
      weightFill = topBounce(p, n, weightOpen);
      weightSunlit = topSunlit(p, n);
      csm_DiffuseColor = vec4(ironPaint(diffuse, p), 1.0);
    }
  }
`;

class WeightMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...weightUniforms, ...sectionUniforms, ...sunShadowUniforms, ...shaftLightUniforms, ...lanternLightUniforms },
      patchMap: skyPatchMap("vWeightWorld", "weightSunlit", "weightOpen", "weightFill"),
      color: ironColour,
      roughness: ironRoughness,
      metalness: 0,
      clippingPlanes: uncut,
      clipShadows: true,
      dithering: true,
    });
  }
}

class WeightDepthMaterial extends PartDepthMaterial {
  constructor() {
    super({ uHangLift: weightUniforms.uWeightLift, cut: false });
  }
}

extend({ WeightMaterial, WeightDepthMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    weightMaterial: ThreeElement<typeof WeightMaterial>;
    weightDepthMaterial: ThreeElement<typeof WeightDepthMaterial>;
  }
}

/** The weight on its cable, rising in the tube as the clockwork is wound. */
export function Weight() {
  const [geometry] = useState(createWeight);
  const mesh = useRef<Mesh>(null);

  useFrame(() => {
    weightUniforms.uWeightLift.value = weightAt(clockworkWound()) - weight.rest;
    if (mesh.current) mesh.current.visible = store.story.position >= shownFrom;
  });

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} castShadow receiveShadow>
      <weightMaterial />
      <weightDepthMaterial attach="customDepthMaterial" />
    </mesh>
  );
}
