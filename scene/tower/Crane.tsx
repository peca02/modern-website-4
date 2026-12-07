"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import {
  BackSide,
  Color,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Plane,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Group,
  type IUniform,
  type Mesh,
} from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { closingProgress, closingShown } from "@/lib/build";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { mixOklab, rgbOf, type Rgb } from "@/lib/palette";
import { store } from "@/lib/store";
import { sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";
import { craneAt, createCranePose, hookBlockHeight, mast } from "@/scene/tower/crane";
import { createCraneParts } from "@/scene/tower/craneGeometry";

/**
 * The crane (scene/tower/crane.ts places it): painted iron, lit by the sun and the computed sky like the stones and
 * seen through the same fog. It is not cut by the section. It appears by the stones' screen-door while the section
 * opens; its mast is drawn only up to the slewing head, so it grows inside the climbing frame as the head climbs.
 * Everything is mounted visible, so scene/Readiness.tsx compiles it (three compiles only visible objects), and the
 * first frame hides what is not yet there.
 */

const craneUniforms = {
  uCraneShown: { value: 0 },
} satisfies Record<string, IUniform>;

/** The stones' screen-door, so the crane and its shadow arrive the way they do. */
const craneDoorGlsl = /* glsl */ `
  uniform float uCraneShown;
  bool craneHidden() {
    float threshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    return uCraneShown < 1.0 && threshold >= uCraneShown;
  }
`;

function colourOf(rgb: Rgb): Color {
  return new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace);
}

/** Iron painted the chart's ink, weathered a little toward the stone. */
const ironColour = colourOf(mixOklab(rgbOf("chartInk"), rgbOf("granite"), 0.1));
/** Wire rope and chain, darker and oilier. */
const ropeColour = colourOf(rgbOf("chartInk"));
const graniteColour = colourOf(rgbOf("granite"));
const glassColour = colourOf(rgbOf("chartInk"));

/** The mast is cut at the bottom of the slewing head: a plane that keeps what lies below it. */
const mastCut = [new Plane(new Vector3(0, -1, 0), 0)];
/** The slewing head's turntable starts this far under the jib's bottom chords (scene/tower/craneGeometry.ts). */
const turntableDepth = 0.55;

class IronMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor(colour: Color = ironColour, roughness = 0.62) {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader: /* glsl */ `
        varying vec3 vIronWorld;
        void main() {
          vIronWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        }
      `,
      fragmentShader: /* glsl */ `
        ${noiseGlsl}
        ${skyGlsl}
        ${contactGlsl}
        ${craneDoorGlsl}
        varying vec3 vIronWorld;
        void main() {
          {
            if (craneHidden()) discard;
            // Weathered paint: a broad mottle and a finer one.
            float mottle = 0.5 * gradientNoise(vIronWorld.xz * 0.9 + vIronWorld.y * 0.6).x + 0.5 * gradientNoise(vIronWorld.zy * 4.0).x;
            csm_DiffuseColor = vec4(diffuse * (0.92 + 0.12 * mottle), 1.0);
          }
        }
      `,
      uniforms: { ...atmosphere, ...craneUniforms, ...sectionUniforms, ...sunShadowUniforms },
      patchMap: skyPatchMap("vIronWorld", "towerSunlight(vIronWorld)"),
      color: colour,
      roughness,
      metalness: 0,
      dithering: true,
    });
  }
}

/** The crane in the sun's shadow map, fading in by the same screen-door. three copies the mast's cut onto it. */
class IronDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor() {
    super({
      baseMaterial: MeshDepthMaterial,
      fragmentShader: /* glsl */ `
        ${craneDoorGlsl}
        void main() {
          if (craneHidden()) discard;
        }
      `,
      uniforms: craneUniforms,
      side: BackSide,
    });
  }
}

extend({ IronMaterial, IronDepthMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    ironMaterial: ThreeElement<typeof IronMaterial>;
    ironDepthMaterial: ThreeElement<typeof IronDepthMaterial>;
  }
}

const up = new Vector3(0, 1, 0);

/** Points a sling leg (a unit chain along +y) from the hook's tip to a lifting point, in the crane's frame. */
function placeLeg(leg: Mesh | null, tip: Vector3, to: { x: number; y: number; z: number }, scratch: Vector3, turn: Quaternion): void {
  if (!leg) return;
  scratch.set(to.x - mast.x, to.y, to.z - mast.z).sub(tip);
  const length = scratch.length();
  leg.position.copy(tip);
  leg.quaternion.copy(turn.setFromUnitVectors(up, scratch.divideScalar(Math.max(length, 1e-6))));
  leg.scale.set(1, length, 1);
}

/** The crane that lays the stones and holds the closing stone for "Lower the stone". */
export function Crane() {
  const [parts] = useState(createCraneParts);
  const [pose] = useState(createCranePose);
  const root = useRef<Group>(null);
  const frame = useRef<Group>(null);
  const head = useRef<Group>(null);
  const trolley = useRef<Group>(null);
  const ropes = useRef<Mesh>(null);
  const hook = useRef<Group>(null);
  const legA = useRef<Mesh>(null);
  const legB = useRef<Mesh>(null);
  const scratch = useRef({ tip: new Vector3(), leg: new Vector3(), turn: new Quaternion() });

  useFrame(() => {
    const position = store.story.position;
    const closing = closingShown(closingProgress(position, store.interaction.stone), store.motion === "still");
    const setAt = store.interaction.stoneSetAt;
    const sinceSet = Number.isNaN(setAt) ? Infinity : store.clock.time - setAt;
    craneAt(position, closing, sinceSet, pose);

    craneUniforms.uCraneShown.value = pose.shown;
    if (root.current) root.current.visible = pose.shown > 0;
    const cut = mastCut[0];
    if (cut) cut.constant = pose.jibY - turntableDepth;
    frame.current?.position.setY(pose.jibY);
    if (head.current) {
      head.current.position.setY(pose.jibY);
      head.current.rotation.y = -pose.slew;
    }
    trolley.current?.position.setX(pose.reach);
    const drop = pose.hookY - pose.jibY;
    hook.current?.position.setY(drop);
    // The ropes run from the trolley's sheaves to the top of the hook block.
    ropes.current?.scale.setY(Math.max(-0.34 - (drop + hookBlockHeight), 0.01));

    const { tip, leg, turn } = scratch.current;
    tip.set(Math.cos(pose.slew) * pose.reach, pose.hookY, Math.sin(pose.slew) * pose.reach);
    for (const mesh of [legA.current, legB.current]) if (mesh) mesh.visible = pose.sling;
    if (pose.sling) {
      placeLeg(legA.current, tip, pose.slingA, leg, turn);
      placeLeg(legB.current, tip, pose.slingB, leg, turn);
    }
  });

  return (
    <group ref={root} position={[mast.x, 0, mast.z]}>
      <mesh geometry={parts.plinth} castShadow receiveShadow>
        <ironMaterial args={[graniteColour, 0.86]} />
        <ironDepthMaterial attach="customDepthMaterial" />
      </mesh>
      <mesh geometry={parts.mast} castShadow receiveShadow>
        <ironMaterial clippingPlanes={mastCut} clipShadows />
        <ironDepthMaterial attach="customDepthMaterial" />
      </mesh>
      <group ref={frame}>
        <mesh geometry={parts.climbingFrame} castShadow receiveShadow>
          <ironMaterial />
          <ironDepthMaterial attach="customDepthMaterial" />
        </mesh>
      </group>
      <group ref={head}>
        <mesh geometry={parts.slewing} castShadow receiveShadow>
          <ironMaterial />
          <ironDepthMaterial attach="customDepthMaterial" />
        </mesh>
        <mesh geometry={parts.counterweight} castShadow receiveShadow>
          <ironMaterial args={[graniteColour, 0.86]} />
          <ironDepthMaterial attach="customDepthMaterial" />
        </mesh>
        <mesh geometry={parts.cabGlass} castShadow receiveShadow>
          <ironMaterial args={[glassColour, 0.08]} />
          <ironDepthMaterial attach="customDepthMaterial" />
        </mesh>
        <group ref={trolley}>
          <mesh geometry={parts.trolley} castShadow receiveShadow>
            <ironMaterial />
            <ironDepthMaterial attach="customDepthMaterial" />
          </mesh>
          <mesh ref={ropes} geometry={parts.ropes} position={[0, -0.34, 0]} castShadow receiveShadow>
            <ironMaterial args={[ropeColour, 0.4]} />
            <ironDepthMaterial attach="customDepthMaterial" />
          </mesh>
          <group ref={hook}>
            <mesh geometry={parts.hookBlock} castShadow receiveShadow>
              <ironMaterial />
              <ironDepthMaterial attach="customDepthMaterial" />
            </mesh>
          </group>
        </group>
      </group>
      <mesh ref={legA} geometry={parts.slingLeg} castShadow receiveShadow>
        <ironMaterial args={[ropeColour, 0.4]} />
        <ironDepthMaterial attach="customDepthMaterial" />
      </mesh>
      <mesh ref={legB} geometry={parts.slingLeg} castShadow receiveShadow>
        <ironMaterial args={[ropeColour, 0.4]} />
        <ironDepthMaterial attach="customDepthMaterial" />
      </mesh>
    </group>
  );
}
