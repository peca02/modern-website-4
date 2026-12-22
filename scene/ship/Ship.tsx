"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { Matrix4, MeshStandardMaterial, Vector3, type IUniform, type Mesh } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { shipHull, shipPoint, shipTurned } from "@/lib/lighthouse/ship";
import { tideHeight } from "@/lib/lighthouse/tide";
import { mixOklab, rgbOf } from "@/lib/palette";
import { store } from "@/lib/store";
import { isAboard } from "@/scene/direction";
import { handLampUniforms } from "@/scene/handLamp";
import { lampUniforms } from "@/scene/lantern/lampLight";
import { createShip, shipMaterials, shipRail } from "@/scene/ship/shipGeometry";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { colourOf } from "@/scene/tower/iron";
import { woodGlsl } from "@/scene/tower/wood";

/**
 * Landfall's ship (scene/ship/shipGeometry.ts), riding the swell as store.ship lays her: weathered grey paint on the bulwarks, a
 * varnished teak cap rail and scrubbed deck planks, all dark enough under the moon that the text over them reads (white
 * paint would outshine everything but the lights). The moon's light and the sky's reach her as they reach the tower;
 * her own rails shade her deck and plating (shipSunlit, from the hull's plan), since she lies outside the shadow map.
 */

const paintColour = colourOf(mixOklab(rgbOf("chartInk"), rgbOf("granite"), 0.86));
/** Varnished teak and scrubbed deck planks, sRGB; only in the scene, never in the page palette. */
const teak = [0.4, 0.32, 0.25] as const;
const planks = [0.43, 0.4, 0.36] as const;
/** The deck's planks run fore and aft, this wide, with pitch in their seams; their butts lie staggered. */
const plank = { width: 0.13, seam: 0.008, length: 5.2 } as const;

/** The fill on faces the moon does not reach, as shares of its light: everywhere, and more low over the moonlit deck. */
const fill = { all: 0.13, deck: 0.12 } as const;

const shipUniforms = {
  /** Unit vector toward the light in the ship's frame. */
  uShipLight: { value: new Vector3(0, 1, 0) },
} satisfies Record<string, IUniform>;

const linear = (rgb: readonly [number, number, number]) => {
  const { r, g, b } = colourOf(rgb);
  return `vec3(${float(r)}, ${float(g)}, ${float(b)})`;
};

class ShipMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader: /* glsl */ `
        attribute vec2 aPiece;
        attribute vec2 aGrain;
        varying vec3 vShipWorld;
        varying vec3 vShip;
        varying vec3 vShipNormal;
        varying vec2 vPiece;
        varying vec2 vShipGrain;
        void main() {
          vShip = position;
          vShipNormal = normal;
          vPiece = aPiece;
          vShipGrain = aGrain;
          vShipWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        }
      `,
      fragmentShader: /* glsl */ `
        ${noiseGlsl}
        ${skyGlsl}
        ${woodGlsl}
        uniform vec3 uShipLight;
        varying vec3 vShipWorld;
        varying vec3 vShip;
        varying vec3 vShipNormal;
        varying vec2 vPiece;
        varying vec2 vShipGrain;
        float shipSun;
        float shipSky;
        vec3 shipBounce;

        // The hull's half-breadth and its deck's height at a station (lib/lighthouse/ship.ts hullBreadth, hullDeck).
        float shipBreadth(float z) {
          float rest = 1.0 - clamp((z + ${float(shipHull.stem)}) / ${float(shipHull.stem)}, 0.0, 1.0);
          return ${float(shipHull.halfBreadth)} * (1.0 - pow(rest, 2.2));
        }
        float shipDeck(float z) {
          float rest = max(-z / ${float(shipHull.stem)}, 0.0);
          return ${float(shipHull.deck)} + ${float(shipHull.sheer)} * rest * rest;
        }

        // The share of the light that reaches p past the rail it comes over, and past the cap over the plating below it.
        float shipSunlit(vec3 p) {
          vec3 l = uShipLight;
          if (l.y <= 0.0 || abs(l.x) < 1e-3) return 1.0;
          float side = sign(l.x);
          float t = max(shipBreadth(p.z) - side * p.x, 0.0) / abs(l.x);
          t = max(shipBreadth(p.z + t * l.z) - side * p.x, 0.0) / abs(l.x);
          float rail = shipDeck(p.z + t * l.z) + ${float(shipHull.rail)};
          float spread = 0.004 + 0.0047 * t;
          float lit = smoothstep(-spread, spread, p.y + t * l.y - rail);
          if (side * p.x > 0.0) return p.y > rail - ${float(shipRail.thickness)} - 0.005 ? 1.0 : lit;
          float inset = shipBreadth(p.z) - abs(p.x);
          float under = shipDeck(p.z) + ${float(shipHull.rail - shipRail.thickness)};
          float reach = max(${float(shipRail.width / 2)} - inset, 0.0) / abs(l.x);
          if (p.y < under - 0.005 && reach > 0.0) lit *= smoothstep(0.004, -0.004, p.y + reach * l.y - under);
          return lit;
        }

        void main() {
          {
            float footprint = max(length(fwidth(vShip)), 1e-4);
            vec3 albedo;
            float rough;
            shipSun = shipSunlit(vShip);
            float over = vShip.y - shipDeck(vShip.z);
            float inboard = max(shipBreadth(vShip.z) - abs(vShip.x), 0.0);
            // The bulwarks hide the sky low over the deck's edge; under the cap the plating sees little of it.
            shipSky = 1.0 - 0.5 * (1.0 - inboard / sqrt(inboard * inboard + 1.2));
            if (vPiece.x < ${float(shipMaterials.paint + 0.5)}) {
              float mottle = 0.5 * gradientNoise(vShip.zy * 1.7).x + 0.5 * gradientNoise(vShip.zy * vec2(11.0, 5.0)).x;
              float streaks = gradientNoise(vec2(vShip.z * 16.0, vShip.y * 0.9)).x;
              albedo = diffuse * (1.0 + 0.12 * mottle - 0.08 * max(streaks, 0.0));
              rough = 0.55 + 0.1 * mottle;
              if (over > -0.02) shipSky = mix(0.4, 0.75, clamp(over, 0.0, 1.0));
            } else if (vPiece.x < ${float(shipMaterials.teak + 0.5)}) {
              albedo = woodGrain(${linear(teak)}, vShipGrain.x, vShipGrain.y, vPiece.y, footprint);
              rough = 0.38;
              shipSky = over > 0.9 ? 1.0 : shipSky;
            } else {
              float row = floor(vShip.x / ${float(plank.width)});
              float across = vShip.x - row * ${float(plank.width)};
              float shifted = vShip.z / ${float(plank.length)} + fract(row * 0.382);
              float along = fract(shifted) * ${float(plank.length)};
              float seed = fract(sin(dot(vec2(row, floor(shifted)), vec2(12.9898, 78.233))) * 43758.5453);
              albedo = woodGrain(${linear(planks)}, vShip.z, vShip.x, seed, footprint);
              float edge = min(min(across, ${float(plank.width)} - across) * 2.0, min(along, ${float(plank.length)} - along) * 2.0);
              float seam = 1.0 - smoothstep(${float(plank.seam)} - 0.5 * footprint, ${float(plank.seam)} + 0.5 * footprint + 1e-4, edge);
              seam *= min(1.0, ${float(plank.seam)} * 2.0 / footprint);
              albedo *= 1.0 - 0.8 * seam;
              rough = 0.7;
            }
            // What the moonlit deck, the rigging and the sea give back, by eye: without it a side turned from the moon is black.
            vec3 facing = normalize(vShipNormal);
            shipBounce = uSunLight * (${float(fill.all)} + ${float(fill.deck)} * (0.5 - 0.5 * facing.y) * exp(-0.8 * max(over, 0.0)));
            csm_DiffuseColor = vec4(albedo, 1.0);
            csm_Roughness = rough;
          }
        }
      `,
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...shipUniforms },
      patchMap: skyPatchMap("vShipWorld", "shipSun", "shipSky", "shipBounce"),
      color: paintColour,
      roughness: 0.55,
      metalness: 0,
      dithering: true,
    });
  }
}

extend({ ShipMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    shipMaterial: ThreeElement<typeof ShipMaterial>;
  }
}

/** Mounted from the start, so its program compiles with the rest, and drawn only while the visitor stands aboard. */
export function Ship() {
  const [geometry] = useState(createShip);
  const mesh = useRef<Mesh>(null);
  const scratch = useRef({ x: new Vector3(), y: new Vector3(), z: new Vector3(), at: new Vector3(), turn: new Matrix4() });

  useFrame(() => {
    const ship = mesh.current;
    if (!ship) return;
    const position = store.story.position;
    ship.visible = isAboard(position);
    if (!ship.visible) return;
    const { x, y, z, at, turn } = scratch.current;
    shipTurned(1, 0, 0, store.ship, 1, x);
    shipTurned(0, 1, 0, store.ship, 1, y);
    shipTurned(0, 0, 1, store.ship, 1, z);
    shipPoint(0, 0, 0, store.ship, tideHeight(store.tide), at);
    ship.matrix.makeBasis(x, y, z).setPosition(at);
    ship.matrixWorldNeedsUpdate = true;
    const light = shipUniforms.uShipLight.value;
    light.copy(atmosphere.uSunDirection.value).applyMatrix4(turn.makeBasis(x, y, z).transpose());
  });

  return (
    <mesh ref={mesh} geometry={geometry} matrixAutoUpdate={false} frustumCulled={false}>
      <shipMaterial />
    </mesh>
  );
}
