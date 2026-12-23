"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import { type Color, Matrix3, Matrix4, MeshStandardMaterial, Vector3, type IUniform, type Mesh } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { shipHull, shipPoint, shipStation, shipTurned } from "@/lib/lighthouse/ship";
import { tideHeight } from "@/lib/lighthouse/tide";
import { mixOklab, rgbOf } from "@/lib/palette";
import { store } from "@/lib/store";
import { handLampUniforms } from "@/scene/handLamp";
import { lampUniforms } from "@/scene/lantern/lampLight";
import { bollardPlace, createShip, shipBollard, shipMargin, shipMaterials, shipPins, shipRail, shipStay } from "@/scene/ship/shipGeometry";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { colourOf, ironGlsl, ironRoughness } from "@/scene/tower/iron";
import { woodGlsl } from "@/scene/tower/wood";

/**
 * Landfall's ship (scene/ship/shipGeometry.ts), riding the swell as store.ship lays her: weathered grey paint on riveted
 * plating, a teak cap rail, scrubbed deck planks, painted iron and manila rope, all dark enough under the moon that the
 * text over them reads (white paint would outshine everything but the lights). The moon's light and the sky's reach her
 * as they reach the tower; she lies outside the shadow map, so what shades her is worked out from her own plan: her
 * rails (shipSunlit), and on the port side her stays, the pin rail with its coil and the bollard (fittingsLit).
 */

const paintColour = colourOf(mixOklab(rgbOf("chartInk"), rgbOf("granite"), 0.86));
/** Weathered teak, scrubbed deck planks, manila and rust, sRGB; only in the scene, never in the page palette. */
const teak = [0.4, 0.33, 0.26] as const;
const manila = [0.44, 0.405, 0.34] as const;
const rust = [0.36, 0.23, 0.15] as const;
const planks = [0.43, 0.4, 0.36] as const;
/** The ship's own ironwork, blacker than the works' (scene/tower/iron.ts), whose ink shows as a bright blue in the moon this near. */
const deckIron = colourOf(mixOklab(rgbOf("chartInk"), rgbOf("granite"), 0.7)).multiplyScalar(0.3);
/** The deck's planks run fore and aft, this wide, with pitch in their seams; their butts lie staggered. */
const plank = { width: 0.13, seam: 0.008, length: 5.2, beams: 0.61 } as const;
/** The cap rail's boards and the slanting scarf that joins them; the plating's plates and rivets. Metres of arc from the stem. */
const scarf = { every: 4.4, first: 2.9, half: 0.24, nib: 0.095, seam: 0.0035 } as const;
const plates = { every: 4.5, first: 3, rivet: 0.012, proud: 0.005, pitch: 0.11 } as const;

/** The fill on faces the moon does not reach, as shares of its light: everywhere, and more low over the moonlit deck. */
const fill = { all: 0.13, deck: 0.12 } as const;

/** Her frame in the world this frame (x to starboard, y up from the waterline, z aft), for what flies off her (scene/ship/Spray.tsx). */
export const shipFrame = new Matrix4();

const shipUniforms = {
  /** Unit vector toward the light in the ship's frame. */
  uShipLight: { value: new Vector3(0, 1, 0) },
  /** Turns a direction from the ship's frame into the world. */
  uShipTurn: { value: new Matrix3() },
} satisfies Record<string, IUniform>;

const vec3 = ({ r, g, b }: Color) => `vec3(${float(r)}, ${float(g)}, ${float(b)})`;
const linear = (rgb: readonly [number, number, number]) => vec3(colourOf(rgb));
/** Whether this piece's material is the one named or one numbered below it. */
const upTo = (material: keyof typeof shipMaterials) => `vPiece.x < ${float(shipMaterials[material] + 0.5)}`;

/** The bollard's place in plan in the ship's frame, and the way its posts stand from its middle. */
const bollard = (() => {
  const { middle, along } = bollardPlace();
  return { x: middle.x, z: middle.z, alongX: along.x, alongZ: along.z };
})();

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
        ${ironGlsl}
        uniform vec3 uShipLight;
        uniform mat3 uShipTurn;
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

        // How far inboard of the rail's line p lies, square to it.
        float shipInset(vec3 p) {
          float slope = (shipBreadth(p.z + 0.02) - shipBreadth(p.z - 0.02)) / 0.04;
          return (shipBreadth(p.z) - abs(p.x)) / sqrt(1.0 + slope * slope);
        }

        // The share of the light that reaches p past the rail it comes over and past the cap over what stands below it.
        float shipSunlit(vec3 p, bool below) {
          vec3 l = uShipLight;
          if (l.y <= 0.0 || abs(l.x) < 1e-3) return 1.0;
          float side = sign(l.x);
          float t = max(shipBreadth(p.z) - side * p.x, 0.0) / abs(l.x);
          t = max(shipBreadth(p.z + t * l.z) - side * p.x, 0.0) / abs(l.x);
          float rail = shipDeck(p.z + t * l.z) + ${float(shipHull.rail)};
          float spread = 0.004 + 0.0047 * t;
          float lit = smoothstep(-spread, spread, p.y + t * l.y - rail);
          float inset = shipInset(p);
          float under = shipDeck(p.z) + ${float(shipHull.rail - shipRail.thickness)};
          if (!below) return side * p.x > 0.0 ? 1.0 : lit;
          if (side * p.x > 0.0) return inset > -0.05 ? 0.0 : 1.0;
          float reach = max(${float(shipRail.width / 2)} - inset, 0.0) / abs(l.x);
          if (reach > 0.0) lit *= smoothstep(0.004, -0.004, min(p.y, under - 0.005) + reach * l.y - under);
          return lit;
        }

        float stayDepth(float over) {
          return ${float(shipStay.waist)} + ${float(shipStay.foot.more)} * (1.0 - smoothstep(${float(shipStay.foot.from)}, ${float(shipStay.foot.to)}, over))
            + ${float(shipStay.head.more)} * smoothstep(${float(shipStay.head.from)}, ${float(shipStay.head.to)}, over);
        }

        // 1 inside [-half, half], 0 outside, over a soft edge.
        float shipBand(float x, float halfWidth, float soft) {
          return 1.0 - smoothstep(halfWidth - soft, halfWidth + soft, abs(x));
        }

        // What the port bulwark's fittings leave of the light at a place along the rail, inboard of the plate and over the deck.
        float bulwarkLit(float arc, float inboard, float over, vec3 p, float soft) {
          float slope = (shipBreadth(p.z + 0.02) - shipBreadth(p.z - 0.02)) / 0.04;
          vec3 l = uShipLight;
          float scale = inversesqrt(1.0 + slope * slope);
          float along = (l.z - slope * l.x) * scale;
          float inward = (l.x + slope * l.z) * scale;
          if (inward < 0.05 || p.x > 0.0) return 1.0;
          float lit = 1.0;
          // The nearest stay the light comes past: its web, met where the ray crosses it, and its flange.
          float turn = (arc - ${float(shipStay.first)}) / ${float(shipStay.every)};
          float gap = ${float(shipStay.every)} * (floor(turn) + (along > 0.0 ? 1.0 : 0.0) - turn);
          if (abs(along) > 0.01) {
            float t = gap / along;
            float h = over + l.y * t;
            if (h < ${float(shipHull.rail - shipRail.thickness)}) lit *= smoothstep(-soft, soft, inboard + inward * t - stayDepth(h));
          }
          float t = max(stayDepth(over) - inboard, 0.0) / inward;
          t = max(stayDepth(over + l.y * t) - inboard, 0.0) / inward;
          float near = turn + along * t / ${float(shipStay.every)};
          near = (near - floor(near + 0.5)) * ${float(shipStay.every)};
          if (t > 0.0 && over + l.y * t < ${float(shipHull.rail - shipRail.thickness)}) lit *= 1.0 - shipBand(near, ${float(shipStay.flange.width / 2)}, soft);
          // The pin rail and the coil.
          t = max(${float((shipPins.inboard[0] + shipPins.inboard[1]) / 2)} - inboard, 0.0) / inward;
          vec2 at = vec2(arc + along * t - ${float(shipPins.arc)}, over + l.y * t - ${float((shipPins.heights[0] + shipPins.heights[1]) / 2)});
          float deep = ${float((shipPins.heights[1] - shipPins.heights[0]) / 2)} + ${float((shipPins.inboard[1] - shipPins.inboard[0]) / 2)} * l.y / inward;
          if (t > 0.0) lit *= 1.0 - shipBand(at.x, ${float(shipPins.half)}, soft) * shipBand(at.y, deep, soft);
          t = max(${float(shipPins.coil.inboard)} - inboard, 0.0) / inward;
          at = vec2(arc + along * t - ${float(shipPins.coil.arc)}, (${float(shipPins.coil.top)} - over - l.y * t) / ${float(shipPins.coil.length)});
          float wide = ${float(shipPins.coil.half)} * 2.0 * sqrt(clamp(at.y * (1.03 - at.y), 0.0, 1.0)) * (0.3 + 0.7 * clamp(at.y, 0.0, 1.0));
          float hollow = wide - 0.06;
          lit *= 1.0 - shipBand(at.x, wide + 0.012, 0.008) * step(-0.02, at.y) * step(at.y, 1.04) * (1.0 - shipBand(at.x, hollow, 0.012) * step(0.0, hollow));
          return lit;
        }

        // The bollard on the deck: the share of the light past it (x) and of the open sky beside it (y).
        vec2 bollardOpen(vec3 p, float soft) {
          vec2 l = uShipLight.xz;
          float flat2 = max(dot(l, l), 1e-4);
          vec2 middle = vec2(${float(bollard.x)}, ${float(bollard.z)});
          vec2 row = vec2(${float(bollard.alongX)}, ${float(bollard.alongZ)});
          if (dot(p.xz - middle, p.xz - middle) > 4.0) return vec2(1.0);
          float floorAt = shipDeck(${float(bollard.z)}) + 0.02;
          vec2 open = vec2(1.0);
          for (int i = -1; i <= 1; i += 2) {
            vec2 away = middle + float(i) * ${float(shipBollard.posts)} * row - p.xz;
            float t = dot(away, l) / flat2;
            float h = p.y + uShipLight.y * t - floorAt;
            float off = length(away - t * l);
            float r = h > ${float(shipBollard.height - 0.12)} ? ${float(shipBollard.head)} : ${float(shipBollard.radius)};
            if (t > 0.0) open.x *= 1.0 - shipBand(off, r, soft) * (1.0 - smoothstep(-soft, soft, h - ${float(shipBollard.height)}));
            open.y *= 1.0 - 0.45 * exp(-max(length(away) - ${float(shipBollard.radius)}, 0.0) / 0.12);
          }
          vec2 at = p.xz - middle;
          vec2 base = abs(vec2(dot(at, vec2(row.y, -row.x)), dot(at, row))) - vec2(${float(shipBollard.base.across)}, ${float(shipBollard.base.half)});
          float beside = length(max(base, 0.0));
          if (p.y < floorAt + 0.02) open.y *= 1.0 - 0.4 * exp(-beside / 0.04);
          return open;
        }

        // A rivet's dome at q from its centre: its height's slope (xy) and how far q lies on it (z).
        vec3 rivet(vec2 q) {
          float r2 = dot(q, q) / ${float(plates.rivet ** 2)};
          float on = 1.0 - smoothstep(0.7, 1.0, r2);
          return vec3(-${float((2 * plates.proud) / plates.rivet ** 2)} * q * step(r2, 1.0), on);
        }

        // A row of rivets along v at u = 0.
        vec3 rivetRow(float u, float v) {
          return rivet(vec2(u, (fract(v / ${float(plates.pitch)}) - 0.5) * ${float(plates.pitch)}));
        }

        // The normal n tilted by a surface height whose screen derivatives are given.
        vec3 bumped(vec3 p, vec3 n, vec2 dh) {
          vec3 sx = dFdx(p);
          vec3 sy = dFdy(p);
          vec3 r1 = cross(sy, n);
          vec3 r2 = cross(n, sx);
          float det = dot(sx, r1);
          return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2));
        }

        // Teak that has stood in the weather: silvered in patches, its grain open, a figure of flames along the board.
        vec3 weatheredTeak(vec3 base, float along, float across, float seed, float footprint) {
          vec3 wood = woodGrain(base, along, across, seed, footprint);
          float bend = gradientNoise(vec2(along * 0.5 + seed * 23.0, across * 3.0)).x * 0.05;
          float figure = gradientNoise(vec2(along * 0.45 + seed * 9.0, (across + bend) * 46.0)).x;
          float pores = gradientNoise(vec2(along * 5.0 + seed * 3.0, across * 260.0)).x;
          float coarse = 1.0 - smoothstep(0.008, 0.03, footprint);
          float fine = 1.0 - smoothstep(0.0012, 0.005, footprint);
          float silver = smoothstep(-0.3, 0.5, gradientNoise(vec2(along * 0.4 + seed * 40.0, across * 12.0)).x);
          wood = mix(wood, vec3(1.1, 1.06, 0.97) * dot(wood, vec3(0.3, 0.55, 0.15)), 0.15 + 0.3 * silver);
          return wood * (1.0 - 0.27 * coarse * smoothstep(0.02, 0.4, figure)) * (1.0 - 0.3 * fine * smoothstep(0.1, 0.45, pores));
        }

        // A thin dark line at this distance, held to a pixel's width and faded where it is finer than one.
        float shipLine(float away, float width, float footprint) {
          float line = 1.0 - smoothstep(0.5 * width - 0.5 * footprint, 0.5 * width + 0.5 * footprint + 1e-5, away);
          return line * min(1.0, 1.5 * width / footprint);
        }

        void main() {
          {
            float footprint = max(length(fwidth(vShip)), 1e-4);
            float soft = 0.004 + 0.5 * footprint;
            vec3 facing = normalize(vShipNormal);
            vec2 grainX = dFdx(vShipGrain);
            vec2 grainY = dFdy(vShipGrain);
            vec2 slope = vec2(0.0);
            vec3 albedo;
            float rough;
            float over = vShip.y - shipDeck(vShip.z);
            bool below = ${upTo("paint")} || over < ${float(shipHull.rail - shipRail.thickness - 0.02)};
            shipSun = shipSunlit(vShip, below);
            float inset = shipInset(vShip);
            float inboard = max(inset, 0.0);
            // The bulwarks hide the sky low over the deck's edge; under the cap the plating sees little of it.
            shipSky = 1.0 - 0.5 * (1.0 - inboard / sqrt(inboard * inboard + 1.2));
            if (${upTo("paint")}) {
              float mottle = 0.5 * gradientNoise(vShip.zy * 1.7).x + 0.5 * gradientNoise(vShip.zy * vec2(11.0, 5.0)).x;
              float streaks = gradientNoise(vec2(vShip.z * 16.0, vShip.y * 0.9)).x;
              albedo = diffuse * (1.0 + 0.12 * mottle - 0.05 * max(streaks, 0.0));
              rough = 0.55 + 0.1 * mottle;
              if (over > -0.02) shipSky = mix(0.4, 0.75, clamp(over, 0.0, 1.0));
              float runs = 0.0;
              if (${upTo("plating")}) {
                float arc = vShipGrain.x;
                float high = vShipGrain.y;
                // Rivets along the plate's foot and head, up each stay and either side of a butt, where one plate laps the next.
                float stay = arc - ${float(shipStay.first)};
                stay -= ${float(shipStay.every)} * floor(stay / ${float(shipStay.every)} + 0.5);
                float butt = arc - ${float(plates.first)};
                butt -= ${float(plates.every)} * floor(butt / ${float(plates.every)} + 0.5);
                vec3 rivets = rivetRow(high - 0.052, arc);
                rivets.xy = rivets.yx;
                vec3 head = rivetRow(high - ${float(shipHull.rail - shipRail.thickness - 0.045)}, arc);
                rivets += vec3(head.yx, head.z);
                if (high > 0.1 && high < ${float(shipHull.rail - shipRail.thickness - 0.09)}) {
                  rivets += rivetRow(abs(stay) - 0.055, high) * vec3(sign(stay), 1.0, 1.0);
                  rivets += rivetRow(abs(butt) - 0.032, high) * vec3(sign(butt), 1.0, 1.0);
                }
                float shown = 1.0 - smoothstep(0.35, 1.1, footprint / ${float(plates.rivet)});
                slope = rivets.xy * shown;
                // The lap's edge, and the plate drawn in a little between its stays.
                float edge = butt - 0.066;
                slope.x += 0.7 * shipBand(edge, 0.004, 0.002) * shown;
                slope.x += 0.022 * sin(${float((2 * Math.PI) / shipStay.every)} * stay) * smoothstep(0.0, 0.4, high) * smoothstep(1.0, 0.6, high);
                slope += 0.02 * gradientNoise(vec2(arc, high) * 2.3).yz;
                albedo *= 1.0 - 0.45 * shipLine(abs(edge), 0.005, footprint);
                // Rust weeps from the laps and the rivets at the head and gathers over the waterway.
                float weep = smoothstep(0.1, 0.5, gradientNoise(vec2(arc * 14.0, high * 0.7)).x) * smoothstep(0.05, 0.4, gradientNoise(vec2(arc * 1.1, 7.0)).x + 0.2);
                runs = weep * (0.35 + 0.65 * smoothstep(0.55, 0.0, high)) + 0.35 * smoothstep(0.14, 0.02, high) * (0.6 + mottle) + 0.2 * rivets.z * shown;
                shipSun *= bulwarkLit(arc, inset - ${float(shipRail.plate / 2)}, over, vShip, soft);
              } else if (over < 0.02) {
                runs = 0.3 + 0.6 * mottle;
                albedo *= 0.6;
                rough = 0.3 + 0.2 * mottle;
                shipSun *= bulwarkLit(vShipGrain.x, inset - ${float(shipRail.plate / 2)}, over, vShip, soft);
                shipSky *= 0.8;
              } else runs = 0.5 * smoothstep(0.2, 0.0, over);
              albedo = mix(albedo, ${linear(rust)}, 0.34 * clamp(runs, 0.0, 1.0));
            } else if (${upTo("cap")}) {
              // Boards joined end to end by a slanting scarf with nibbed ends, plugs over the bolts at every stay.
              float turn = (vShipGrain.x - ${float(scarf.first)} - vPiece.y) / ${float(scarf.every)};
              float board = floor(turn + 0.5);
              float from = (turn - board) * ${float(scarf.every)};
              float slant = clamp(vShipGrain.y / ${float(scarf.nib)}, -1.0, 1.0) * ${float(scarf.half)};
              float past = from - slant;
              float lean = abs(vShipGrain.y) < ${float(scarf.nib)} ? ${float(1 / Math.hypot(1, scarf.half / scarf.nib))} : 1.0;
              float seed = fract(0.618 * (board + step(0.0, past)) + vPiece.y);
              albedo = weatheredTeak(${linear(teak)}, vShipGrain.x, vShipGrain.y, seed, footprint);
              float joint = abs(past) * lean;
              albedo *= 1.0 - 0.75 * shipLine(joint, ${float(scarf.seam)}, footprint);
              float bolt = (vShipGrain.x - ${float(shipStay.first)}) / ${float(shipStay.every)};
              bolt = (bolt - floor(bolt + 0.5)) * ${float(shipStay.every)};
              float plug = length(vec2(abs(bolt) - 0.03, vShipGrain.y - 0.05 * sign(bolt)));
              float shown = 1.0 - smoothstep(0.004, 0.012, footprint);
              albedo *= 1.0 - shown * (0.14 * shipBand(plug, 0.012, 0.001) + 0.4 * shipLine(abs(plug - 0.012), 0.002, footprint));
              // Night dew stands on it in patches.
              float dew = smoothstep(-0.12, 0.3, gradientNoise(vShipGrain * vec2(1.1, 11.0) + 3.7).x + 0.3 * gradientNoise(vShipGrain * vec2(6.0, 40.0)).x);
              albedo *= 1.0 - 0.08 * dew;
              rough = mix(0.62, 0.3, dew);
              shipSky = 1.0;
            } else if (${upTo("timber")}) {
              albedo = weatheredTeak(${linear(teak)}, vShipGrain.x, vShipGrain.y, vPiece.y, footprint);
              rough = 0.6;
              if (over < 0.06) {
                // The margin plank's lengths butt square.
                float butt = vShipGrain.x / ${float(plank.length)} + vPiece.y;
                butt = abs(butt - floor(butt + 0.5)) * ${float(plank.length)};
                albedo *= 1.0 - 0.7 * shipLine(butt, 0.006, footprint);
                shipSun *= bulwarkLit(vShipGrain.x, inset - ${float(shipRail.plate / 2)}, over, vShip, soft);
                vec2 open = bollardOpen(vShip, soft);
                shipSun *= open.x;
                shipSky *= open.y;
              }
            } else if (${upTo("deck")}) {
              float row = floor(vShip.x / ${float(plank.width)});
              float across = vShip.x - row * ${float(plank.width)};
              float shifted = vShip.z / ${float(plank.length)} + fract(row * 0.382);
              float along = fract(shifted) * ${float(plank.length)};
              float seed = fract(sin(dot(vec2(row, floor(shifted)), vec2(12.9898, 78.233))) * 43758.5453);
              albedo = woodGrain(${linear(planks)}, vShip.z, vShip.x, seed, footprint);
              float edge = min(min(across, ${float(plank.width)} - across) * 2.0, min(along, ${float(plank.length)} - along) * 2.0);
              float seam = 1.0 - smoothstep(${float(plank.seam)} - 0.5 * footprint, ${float(plank.seam)} + 0.5 * footprint + 1e-4, edge);
              seam *= min(1.0, ${float(plank.seam)} * 2.0 / footprint);
              // The planks end on the margin plank along a payed seam.
              seam = max(seam, shipLine(abs(inset - ${float(shipRail.plate / 2 + shipMargin.waterway + shipMargin.plank)}), ${float(2.5 * plank.seam)}, footprint));
              albedo *= 1.0 - 0.8 * seam;
              // Two plugs in every plank over each beam.
              float beam = (fract(vShip.z / ${float(plank.beams)}) - 0.5) * ${float(plank.beams)};
              float plug = length(vec2(beam - 0.012 * sign(across - ${float(plank.width / 2)}), abs(across - ${float(plank.width / 2)}) - 0.032));
              float shown = 1.0 - smoothstep(0.004, 0.011, footprint);
              albedo *= 1.0 - shown * (0.12 * shipBand(plug, 0.009, 0.001) + 0.35 * shipLine(abs(plug - 0.009), 0.002, footprint));
              float damp = smoothstep(0.0, 0.5, gradientNoise(vShip.xz * vec2(1.9, 0.6)).x + 0.35 * exp(-inboard));
              albedo *= 1.0 - 0.16 * damp;
              rough = 0.7 - 0.22 * damp;
              vec2 open = bollardOpen(vShip, soft);
              shipSun *= open.x;
              shipSky *= open.y;
            } else if (${upTo("iron")}) {
              float worn = 0.5 + 0.6 * gradientNoise(vShip.xz * 23.0 + vShip.y * 31.0).x + 0.5 * gradientNoise(vShip.zy * 71.0).x;
              float wet = smoothstep(0.12, 0.0, over);
              albedo = mix(ironPaint(${vec3(deckIron)}, vShip * 3.0), ${linear(rust)}, 0.3 * smoothstep(0.62 - 0.25 * wet, 1.0, worn));
              rough = ${float(ironRoughness)} - 0.12 * worn;
              shipSky *= 0.85;
              if (facing.y > 0.6 && over < 0.12) shipSun *= bollardOpen(vShip + vec3(0.0, 0.01, 0.0), soft).x;
            } else {
              // Three strands laid right-handed: grooves run round the rope, dark where the strands meet.
              float strand = 3.0 * vShipGrain.y - ${float((2 * Math.PI) / 0.028)} * vShipGrain.x;
              float round = 0.5 + 0.5 * cos(strand);
              float shown = 1.0 - smoothstep(0.003, 0.009, footprint);
              float yarn = gradientNoise(vec2(strand * 2.5, vShipGrain.x * 30.0)).x;
              albedo = ${linear(manila)} * (1.0 + 0.2 * yarn * shown) * mix(0.78, 0.5 + 0.48 * sqrt(round), shown);
              slope = -0.0025 * sin(strand) * vec2(${float((-2 * Math.PI) / 0.028)}, 3.0) * shown;
              rough = 0.9;
              // Loops behind the front ones lie in their shade.
              shipSky *= 0.7;
            }
            if (dot(slope, slope) > 0.0) {
              facing = bumped(vShip, facing, vec2(dot(slope, grainX), dot(slope, grainY)));
              csm_FragNormal = normalize((viewMatrix * vec4(uShipTurn * facing, 0.0)).xyz);
            }
            // What the moonlit deck, the rigging and the sea give back, by eye: without it a side turned from the moon is black.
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

/**
 * Metres from the eye's station within which the ship is drawn. The camera comes aboard and leaves looking at the tower,
 * so she stands behind it until it is within her 17 m of deck ahead of the station.
 */
export const shownWithin = 40;

/** Mounted from the start, so its program compiles with the rest, and drawn only while the eye is near her. */
export function Ship() {
  const [geometry] = useState(createShip);
  const mesh = useRef<Mesh>(null);
  const scratch = useRef({ x: new Vector3(), y: new Vector3(), z: new Vector3(), at: new Vector3(), turn: new Matrix4() });

  useFrame((state) => {
    const ship = mesh.current;
    if (!ship) return;
    const eye = state.camera.position;
    const { ahead, heading } = store.ship;
    ship.visible = Math.hypot(eye.x - shipStation.x - ahead * Math.sin(heading), eye.z - shipStation.z + ahead * Math.cos(heading)) < shownWithin;
    if (!ship.visible) return;
    const { x, y, z, at, turn } = scratch.current;
    shipTurned(1, 0, 0, store.ship, 1, x);
    shipTurned(0, 1, 0, store.ship, 1, y);
    shipTurned(0, 0, 1, store.ship, 1, z);
    shipPoint(0, 0, 0, store.ship, tideHeight(store.tide), at);
    ship.matrix.makeBasis(x, y, z).setPosition(at);
    ship.matrixWorldNeedsUpdate = true;
    shipFrame.copy(ship.matrix);
    shipUniforms.uShipTurn.value.setFromMatrix4(ship.matrix);
    const light = shipUniforms.uShipLight.value;
    light.copy(atmosphere.uSunDirection.value).applyMatrix4(turn.makeBasis(x, y, z).transpose());
  });

  return (
    <mesh ref={mesh} geometry={geometry} matrixAutoUpdate={false} frustumCulled={false}>
      <shipMaterial />
    </mesh>
  );
}
