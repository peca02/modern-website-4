"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { AdditiveBlending, BackSide, BufferGeometry, Float32BufferAttribute, ShaderMaterial, SphereGeometry, Vector3, type Mesh } from "three";
import { beam, beamApex, panelAxes } from "@/lib/light";
import { lamp } from "@/lib/lighthouse/lantern";
import { store } from "@/lib/store";
import { beamLook, beamsGlsl, beamsLit, beamsUniforms, updateBeams } from "@/scene/lantern/beams";
import { glassRenderOrder } from "@/scene/lantern/topMaterials";
import { atmosphere } from "@/scene/sky/atmosphere";

/** Sides round a cone, rings along it (spaced evenly in log distance, so the floor above the sea holds), and its margin over the beam. */
const sides = 48;
const rings = 40;
const margin = 1.04;

/**
 * A closed cone round the beam along +x from the focus (the origin), from the glazing to the beam's reach, a little
 * wider than the beam, wound outward: drawn from inside, it covers every pixel whose ray passes through the beam
 * exactly once, with the depth of the point where the ray leaves it.
 */
function createCone(): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  const radius = (x: number) => (x + beamApex) * Math.tan(beam.spread) * margin;
  for (let i = 0; i < rings; i += 1) {
    const x = beam.start * Math.pow(beam.reach / beam.start, i / (rings - 1));
    const r = radius(x);
    for (let j = 0; j < sides; j += 1) {
      const angle = (2 * Math.PI * j) / sides;
      positions.push(x, r * Math.cos(angle), r * Math.sin(angle));
    }
  }
  const at = (i: number, j: number) => i * sides + (j % sides);
  for (let i = 0; i < rings - 1; i += 1) {
    for (let j = 0; j < sides; j += 1) {
      index.push(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i + 1, j));
    }
  }
  const start = positions.length / 3;
  positions.push(beam.start, 0, 0);
  const end = start + 1;
  positions.push(beam.reach, 0, 0);
  for (let j = 0; j < sides; j += 1) {
    index.push(start, at(0, j + 1), at(0, j));
    index.push(end, at(rings - 1, j), at(rings - 1, j + 1));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

/** A ball round the lantern that holds all of the lens's spill (beamLook.below: a thousandth is left at its edge). */
function createBall(): BufferGeometry {
  return new SphereGeometry(4 * beamLook.below.reach, 32, 16);
}

/**
 * One beam's light on the canvas, where no HDR chain runs (scene/Post.tsx carries it there): drawn from inside its
 * cone, behind which the scene's depth hides it, its floor kept above the sea's crests, with the ray's part inside
 * the beam clipped at still water. The canvas holds what the tone mapping displayed, so additive blending must add the
 * change the light makes to it: taken against the sky at the horizon, which the beams mostly stand against (from the
 * focal plane every level beam lies along it), so the tone mapping's toe and shoulder hold there.
 */
class BeamMaterial extends ShaderMaterial {
  readonly axis: Vector3;

  constructor() {
    const axis = new Vector3(1, 0, 0);
    super({
      uniforms: { ...beamsUniforms, uBeamAxis: { value: axis }, uHorizon: atmosphere.uHorizon },
      vertexShader: /* glsl */ `
        uniform vec3 uBeamSea;
        varying vec3 vBeamWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          world.y = max(world.y, uBeamSea.y);
          vBeamWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        ${beamsGlsl}
        uniform vec3 uBeamAxis;
        uniform vec3 uBeamSea;
        uniform vec3 uHorizon;
        varying vec3 vBeamWorld;
        void main() {
          vec3 direction = normalize(vBeamWorld - cameraPosition);
          float far = direction.y < -1e-6 ? max((uBeamSea.x - cameraPosition.y) / direction.y, 0.0) : 1e9;
          // The ball round the lantern (its axis nought) carries the lens's spill alone.
          float light = dot(uBeamAxis, uBeamAxis) > 0.5 ? beamLit(cameraPosition, direction, far, uBeamAxis) : beamSpill(cameraPosition, direction, far);
          vec3 radiance = uBeamLight * light;
          #ifdef TONE_MAPPING
            vec3 shown = linearToOutputTexel(vec4(toneMapping(uHorizon + radiance), 1.0)).rgb;
            gl_FragColor = vec4(shown - linearToOutputTexel(vec4(toneMapping(uHorizon), 1.0)).rgb, 1.0);
          #else
            gl_FragColor = vec4(radiance, 1.0);
          #endif
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: BackSide,
    });
    this.axis = axis;
  }
}

extend({ BeamMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    beamMaterial: ThreeElement<typeof BeamMaterial>;
  }
}

/** After the glass, so the beams' light falls over the glazing and the lens's rings. */
const beamsRenderOrder = glassRenderOrder.glazing + 1;

const axes: number[] = [];

/**
 * The three beams (scene/lantern/beams.ts): sets their uniforms every frame, after the Director has posed the camera,
 * advanced the lamp and turned the lens; where no HDR chain runs it draws them as three cones at the focus turned
 * along the panels' axes, and in Holdfast the lens's spill round the lantern as a ball, mounted from the start (compiled
 * with the rest) and hidden while the lamp is dark.
 */
export function Beams({ chain }: { chain: boolean }) {
  const [geometry] = useState(createCone);
  const [ball] = useState(createBall);
  const spill = useRef<Mesh>(null);
  const cones = useRef<(Mesh | null)[]>([]);
  const materials = useRef<(BeamMaterial | null)[]>([]);

  useFrame((state) => {
    updateBeams(state.camera);
    if (chain) return;
    const lit = beamsLit();
    panelAxes(store.lens.angle, axes).forEach((angle, k) => {
      const cone = cones.current[k];
      if (cone) {
        cone.visible = lit;
        // three's turn about y by θ carries plan angle a to a − θ; the cone is built along plan angle 0.
        cone.rotation.y = -angle;
      }
      materials.current[k]?.axis.set(Math.cos(angle), 0, Math.sin(angle));
    });
    if (spill.current) spill.current.visible = lit && beamsUniforms.uBeamBelow.value.x > 0;
  });

  if (chain) return null;
  return (
    <group position={[lamp.focus[0], lamp.focus[1], lamp.focus[2]]}>
      {[0, 1, 2].map((k) => (
        <mesh
          key={k}
          ref={(mesh) => {
            cones.current[k] = mesh;
          }}
          geometry={geometry}
          frustumCulled={false}
          renderOrder={beamsRenderOrder}
        >
          <beamMaterial
            ref={(material) => {
              materials.current[k] = material;
            }}
          />
        </mesh>
      ))}
      <mesh ref={spill} geometry={ball} frustumCulled={false} renderOrder={beamsRenderOrder}>
        <beamMaterial axis-x={0} />
      </mesh>
    </group>
  );
}
