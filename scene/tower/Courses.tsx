"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import {
  BackSide,
  BufferGeometry,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  Vector3,
  type Group as Group3,
  type IUniform,
} from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { arrivalSet, arrivalStart, closingProgress, closingShown } from "@/lib/build";
import { float, floatArray } from "@/lib/lighthouse/glsl";
import { wrapHalf } from "@/lib/lighthouse/interior";
import { deckBuild } from "@/lib/lighthouse/lantern";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import { openings, type Opening } from "@/lib/lighthouse/openings";
import {
  bed,
  bore,
  closingStone,
  courses,
  dovetail,
  dowel,
  joint,
  masonryTop,
  ringJoints,
  ringMiddle,
  ringStoneOutline,
  sectionNormal,
  solidCourses,
  stones,
  stoneWorld,
  templateEnds,
  towerGlsl,
  towerProfileGlsl,
  type Stone,
  type TemplateEnds,
} from "@/lib/lighthouse/tower";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { bedCutEnd, closingSet, rainWetness, sectionOffset } from "@/scene/direction";
import { trial, trialUniforms } from "@/scene/trial";
import { graniteGlsl, rainUniforms, rockWater, wetGlintGlsl } from "@/scene/reef/rock";
import { sectionClosedGlsl, sectionPatchMap, sectionPlanes, sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { handLampUniforms } from "@/scene/handLamp";
import { lampUniforms } from "@/scene/lantern/lampLight";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { contactGlsl, sunShadowUniforms } from "@/scene/sunShadow";
import { countBack, countFront, insideOut, type StencilCount } from "@/scene/stencilCount";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";
import { shaftLightGlsl, shaftLightUniforms } from "@/scene/tower/shaftLight";
import { createCentreStone, createRingStone } from "@/scene/tower/stoneGeometry";

/**
 * The courses: every stone of the tower, instanced, one template per kind of stone and tenon direction. The vertex
 * shader places each stone from the model (towerGlsl stonePoint) and moves it through its arrival from the story
 * position (lib/build.ts), so the build costs no work per frame and plays backwards exactly. The section cuts the
 * stones; their cut faces are capped through the stencil buffer: each stone counts its back faces up and its front
 * faces down, and the cap is drawn where the count is not zero, with the model's joints and dowels. Inside the shaft
 * the stones take the sky's light only as far as the cut and the open top let it in (scene/tower/shaftLight.ts).
 */

/** Story units over which a set stone's glint dies away. */
const glintDecay = 0.006;

const stoneUniforms = {
  uStory: { value: 0 },
  uClosing: { value: 0 },
  /** The closing stone's glint, from the scene clock: it is set at a moment the story position cannot give. */
  uClosingGlint: { value: 0 },
  uStoneWater: { value: new Vector3() },
} satisfies Record<string, IUniform>;

/** The water on the stones' cut faces: none soaks into a cut, so only still water and the swell's reach show. */
const capUniforms = {
  uCutWater: { value: new Vector3() },
} satisfies Record<string, IUniform>;

/** A stone's shade: a fixed hash of its id, 0 to 1. */
function seedOf(id: number): number {
  let h = Math.imul(id + 0x9e3779b9, 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const kindIndex = { centre: 0, ring: 1, facing: 2 } as const;

/** How far an opening reaches to either side of its axis at the bore, where it is widest for the eye (radians). */
const openingReach = Math.max(...openings.map((opening) => opening.inside)) / bore;

/**
 * Which of a stone's edges are joints, as bits for the fragment shader: its template's mortise end (1) and tenon end
 * (2) are plain jambs of an opening; its inner arc (4) is the face of the bore; its outer arc (8) is the tower's face.
 * Two more tell which of its level faces stay open to the light once the courses are laid: its top (16), an opening's
 * sill, and its bed (32), an opening's head.
 */
function edgesOf(stone: Stone): number {
  const ends = templateEnds(stone);
  const bored = stone.course >= solidCourses && stone.ring === 1;
  const meets = (opening: Opening) => Math.abs(wrapHalf(stone.start + stone.span / 2 - opening.angle)) < stone.span / 2 + openingReach;
  const sill = openings.some((opening) => stone.course === opening.course - 1 && meets(opening));
  const head = openings.some((opening) => stone.course === opening.course + opening.courses && meets(opening));
  return (
    (ends.mortise ? 1 : 0) + (ends.tenon ? 2 : 0) + (bored ? 4 : 0) + (stone.kind === "facing" ? 8 : 0) + (sill ? 16 : 0) + (head ? 32 : 0)
  );
}

/** The instance data of a template's stones (attribute layout in the vertex shader below). */
function withStones(geometry: BufferGeometry, group: readonly Stone[]): BufferGeometry {
  const stone0 = new Float32Array(group.length * 4);
  const stone1 = new Float32Array(group.length * 4);
  const stone2 = new Float32Array(group.length * 4);
  const stone3 = new Float32Array(group.length * 4);
  const timing = new Float32Array(group.length * 2);
  group.forEach((stone, i) => {
    const centre = stone.kind === "centre";
    const middle = centre ? stone.outer : ringMiddle(stone);
    stone0.set([Math.cos(stone.start), Math.sin(stone.start), stone.span, stone.inner], i * 4);
    stone1.set([middle, stone.bottom, stone.height, stone.tenon], i * 4);
    stone2.set([kindIndex[stone.kind], seedOf(stone.id), stone.id === closingStone.id ? 1 : 0, edgesOf(stone)], i * 4);
    stone3.set(stone.cut, i * 4);
    timing.set([arrivalStart[stone.id] ?? 0, arrivalSet[stone.id] ?? 0], i * 2);
  });
  geometry.setAttribute("aStone0", new InstancedBufferAttribute(stone0, 4));
  geometry.setAttribute("aStone1", new InstancedBufferAttribute(stone1, 4));
  geometry.setAttribute("aStone2", new InstancedBufferAttribute(stone2, 4));
  geometry.setAttribute("aStone3", new InstancedBufferAttribute(stone3, 4));
  geometry.setAttribute("aArrival", new InstancedBufferAttribute(timing, 2));
  return geometry;
}

type Group = { key: string; geometry: BufferGeometry; insideOut: BufferGeometry; count: number; cut: BufferGeometry | null; cutInsideOut: BufferGeometry | null; cutCount: number };

/** Whether the section's plane, which stands on the axis while any stone is there, meets the stone on its way in or in its seat. */
function crossesPlane(stone: Stone): boolean {
  const [nx, nz] = sectionNormal;
  const at = { x: 0, y: 0, z: 0 };
  let low = Infinity;
  let high = -Infinity;
  const outline =
    stone.kind === "centre"
      ? Array.from({ length: 48 }, (_, k) => ({ u: Math.cos((k * Math.PI) / 24), da: Math.sin((k * Math.PI) / 24), v: 1, dr: 0 }))
      : ringStoneOutline(6, stone.kind === "facing", templateEnds(stone));
  for (const point of outline) {
    for (let t = 0; t <= 20; t += 1) {
      stoneWorld(stone, point, 0, t / 20, 1, at);
      const distance = nx * at.x + nz * at.z;
      low = Math.min(low, distance);
      high = Math.max(high, distance);
    }
  }
  return low < 0.02 && high > -0.02;
}

/** One template per kind of stone, tenon direction and plain ends; a template no stone uses is not built. */
function createGroups(): Group[] {
  const groups: Group[] = [];
  const centres = stones.filter((stone) => stone.kind === "centre");
  const add = (key: string, make: () => BufferGeometry, group: readonly Stone[]) => {
    const geometry = withStones(make(), group);
    const crossed = group.filter(crossesPlane);
    const cut = crossed.length > 0 ? withStones(make(), crossed) : null;
    groups.push({ key, geometry, insideOut: insideOut(geometry), count: group.length, cut, cutInsideOut: cut ? insideOut(cut) : null, cutCount: crossed.length });
  };
  add("centre", createCentreStone, centres);
  const allEnds: TemplateEnds[] = [
    { mortise: false, tenon: false },
    { mortise: true, tenon: false },
    { mortise: false, tenon: true },
    { mortise: true, tenon: true },
  ];
  for (const kind of ["ring", "facing"] as const) {
    for (const tenon of [1, -1] as const) {
      for (const ends of allEnds) {
        const group = stones.filter((stone) => {
          if (stone.kind !== kind || stone.tenon !== tenon) return false;
          const own = templateEnds(stone);
          return own.mortise === ends.mortise && own.tenon === ends.tenon;
        });
        if (group.length === 0) continue;
        const key = `${kind}${tenon < 0 ? " mirrored" : ""}${ends.mortise ? " plain mortise" : ""}${ends.tenon ? " plain tenon" : ""}`;
        add(key, () => createRingStone(kind === "facing", tenon < 0, ends), group);
      }
    }
  }
  return groups;
}

const vertexShader = /* glsl */ `
  ${towerGlsl}
  attribute vec2 aTemplate;
  attribute vec4 aStone0;
  attribute vec4 aStone1;
  attribute vec4 aStone2;
  attribute vec4 aStone3;
  attribute vec2 aArrival;
  uniform float uStory;
  uniform float uClosing;
  uniform float uClosingGlint;
  varying vec3 vStoneWorld;
  varying vec4 vStoneLocal;
  varying vec4 vStoneShape;
  varying vec4 vStoneLook;
  void main() {
    vec4 point = vec4(position, aTemplate.x);
    float kind = aStone2.x;
    vec3 seat = stonePoint(aStone0, aStone1, aStone3, kind, point, aTemplate.y);
    float t = clamp((uStory - aArrival.x) / max(aArrival.y - aArrival.x, 1e-5), 0.0, 1.0);
    vec4 placed = stoneWorld(aStone0, aStone1, aStone3, kind, aStone2.z, point, aTemplate.y, t, uClosing);
    vec3 world = placed.xyz;
    // Before its window a stone is gathered into a point under the reef, where it draws nothing.
    if (uStory < aArrival.x) world = vec3(0.0, -50.0, 0.0);
    csm_Position = world;

    // The normal from the stone's own frame: along its span, up, outward.
    vec2 radial = kind < 0.5 ? (point.z > 0.5 ? normalize(point.xy) : vec2(1.0, 0.0)) : normalize(seat.xz);
    vec2 tangent = vec2(-radial.y, radial.x);
    float alongSpan = aStone1.w < 0.0 ? -normal.x : normal.x;
    vec3 n = alongSpan * vec3(tangent.x, 0.0, tangent.y) + normal.y * vec3(0.0, 1.0, 0.0) + normal.z * vec3(radial.x, 0.0, radial.y);
    if (kind > 1.5 && point.z > 0.99 && normal.z > 0.5) n = vec3(radial.x, -towerSlope(seat.y), radial.y);
    // An end face stands on the line from its inner to its outer corner: radial where the stone is whole, along the
    // jamb where an opening cuts it.
    if (kind > 0.5 && abs(normal.x) > 0.99) {
      vec3 innerCorner = stonePoint(aStone0, aStone1, aStone3, kind, vec4(point.xy, 0.0, 0.0), aTemplate.y);
      vec3 outerCorner = stonePoint(aStone0, aStone1, aStone3, kind, vec4(point.xy, 1.0, 0.0), aTemplate.y);
      vec2 edge = outerCorner.xz - innerCorner.xz;
      vec2 across = normalize(vec2(-edge.y, edge.x));
      n = vec3(across.x, 0.0, across.y) * (dot(across, n.xz) < 0.0 ? -1.0 : 1.0);
    }
    csm_Normal = normalize(n);

    // Where the point lies in the stone's own plan (its tenon at the end): along its ring's middle circle from its
    // mortise end and to its tenon end as the stone is cut, and outward from that circle; for the centre stone,
    // across its face.
    float height = aStone1.z;
    if (kind < 0.5) {
      float radius = point.z * (aStone1.x - ${float(joint / 2)});
      vStoneLocal = vec4(point.x * radius, point.y * radius, 0.0, aTemplate.y * height);
      vStoneShape = vec4(aStone1.x - ${float(joint / 2)}, 0.0, 0.0, height);
    } else {
      float middleRadius = aStone1.x;
      float from = aStone3.x + point.z * (aStone3.y - aStone3.x);
      float to = aStone0.z + aStone3.z + point.z * (aStone3.w - aStone3.z);
      float stoneLength = (to - from) * middleRadius;
      float fromMortise = point.x * stoneLength + point.y;
      vStoneLocal = vec4(fromMortise, stoneLength - fromMortise, length(seat.xz) - middleRadius, aTemplate.y * height);
      vStoneShape = vec4(middleRadius - aStone0.w, 0.0, aStone2.w, height);
    }
    float glint = aStone2.z > 0.5 ? uClosingGlint : uStory >= aArrival.y ? exp(-(uStory - aArrival.y) / ${float(glintDecay)}) : 0.0;
    vStoneLook = vec4(kind, aStone2.y, glint, placed.w);
    vStoneWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
  }
`;

/** The screen-door: a stone that is only partly shown keeps this share of its pixels, the same at front and back. */
const showGlsl = /* glsl */ `
  ${screenDoorGlsl}
  bool stoneHidden(float shown) {
    return screenDoorHidden(shown);
  }
`;

const { neck, head, depth } = dovetail;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${graniteGlsl}
  ${contactGlsl}
  ${shaftLightGlsl}
  ${showGlsl}
  ${wetGlintGlsl}
  uniform vec3 uStoneWater;
  uniform bool uPlainJoints;
  varying vec3 vStoneWorld;
  varying vec4 vStoneLocal;
  varying vec4 vStoneShape;
  varying vec4 vStoneLook;
  float stoneSunlit;
  float stoneSkyOpen;
  vec3 stoneBounce;

  float stoneBox(vec2 p, vec2 low, vec2 high) {
    vec2 d = abs(p - 0.5 * (low + high)) - 0.5 * (high - low);
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  }

  // Signed distance to a convex quad (negative inside).
  float stoneQuad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d) {
    vec2 v[4] = vec2[4](a, b, c, d);
    float best = dot(p - v[0], p - v[0]);
    float s = 1.0;
    for (int i = 0, j = 3; i < 4; j = i, i++) {
      vec2 e = v[j] - v[i];
      vec2 w = p - v[i];
      vec2 q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
      best = min(best, dot(q, q));
      bvec3 cond = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);
      if (all(cond) || all(not(cond))) s *= -1.0;
    }
    return s * sqrt(best);
  }

  // Distance from a point of the stone to its nearest joint, metres: on the top and bed faces to the outline in
  // plan, dovetails included; on the sides to the courses' bed joints and to the stone's ends. A jamb of an opening,
  // the bore's face and the tower's face are no joints. local: from the mortise end, to the tenon end, outward from
  // the middle circle, up from the bed (the centre stone: x, z, 0, up); shape: half the ring's width, 0, the edges'
  // bits (edgesOf), the course's height (the centre stone: its radius, 0, 0, the height).
  float stoneJointDistance(vec4 local, vec4 shape, float kind, float up) {
    float bedJoint = min(local.w, shape.w - local.w);
    if (kind < 0.5) return up > 0.5 ? shape.x - length(local.xy) : bedJoint;
    int edges = int(shape.z + 0.5);
    bool plainMortise = (edges & 1) != 0;
    bool plainTenon = (edges & 2) != 0;
    float inner = (edges & 4) != 0 ? 1e3 : shape.x;
    float outer = (edges & 8) != 0 ? 1e3 : shape.x;
    float y = local.z;
    if (up > 0.5) {
      vec2 n2 = vec2(0.0, ${float(neck / 2)});
      vec2 h2 = vec2(${float(depth)}, ${float(head / 2)});
      vec2 d = vec2(max(plainMortise ? -1e3 : -local.x, plainTenon ? -1e3 : -local.y), max(-(y + inner), y - outer));
      float body = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
      float mortise = plainMortise ? 1e3 : stoneQuad(vec2(local.x, y), vec2(0.0, -n2.y), vec2(h2.x, -h2.y), h2, n2);
      float tenon = plainTenon ? 1e3 : stoneQuad(vec2(-local.y, y), vec2(0.0, -n2.y), vec2(h2.x, -h2.y), h2, n2);
      return -min(max(body, -mortise), tenon);
    }
    float toJoint = bedJoint;
    if (!plainMortise) toJoint = min(toJoint, abs(local.x));
    if (!plainTenon) toJoint = min(toJoint, abs(local.y));
    return toJoint;
  }

  // Whether a face lies inside a joint: a top or a bed another course covers, an end or an arc its neighbour covers. The
  // joints stay open and are finer than the shadow map, so without this the sun or the moon lit them to their depth and
  // they showed as bright broken hairlines. A face is covered once its course and the one over it are complete.
  bool stoneBuried(vec3 p, vec3 n) {
    int edges = int(vStoneShape.z + 0.5);
    // The entrance floor is the solid base's top inside the bore.
    if (n.y > 0.7 && abs(p.y - towerSolidTop) < 0.1 && dot(p.xz, p.xz) < towerBore * towerBore) return false;
    if (n.y > 0.7) return p.y < uTowerSpan.y - 0.1 && (edges & 16) == 0;
    if (p.y > uTowerSpan.y) return false;
    if (n.y < -0.7) return (edges & 32) == 0;
    if (vStoneLook.x < 0.5) return true;
    float outward = dot(n.xz, normalize(p.xz));
    if (outward > 0.7) return (edges & 8) == 0;
    if (outward < -0.7) return (edges & 4) == 0;
    return (edges & (vStoneLocal.x < vStoneLocal.y ? 1 : 2)) == 0;
  }

  void main() {
    {
      if (stoneHidden(vStoneLook.w)) discard;
      vec3 p = vStoneWorld;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      float footprint = max(length(fwidth(p)), 1e-4);
      bool buried = stoneBuried(p, n);
      if (uPlainJoints && buried) {
        stoneSunlit = 0.12;
        stoneSkyOpen = 0.35 * openingSkyOpen(p, n);
        stoneBounce = vec3(0.0);
        csm_DiffuseColor = vec4(diffuse * (0.76 + 0.2 * (vStoneLook.y - 0.5)), 1.0);
        csm_Roughness = 0.72;
        csm_Emissive = vec3(0.0);
      } else {
      vec3 albedo;
      float surfaceRoughness;
      vec3 bumped;
      graniteSurface(p, n, footprint, uStoneWater, diffuse, vStoneLook.y, 1.0, albedo, surfaceRoughness, bumped);
      stoneSkyOpen = shaftSkyOpen(p, n);
      stoneBounce = shaftBounce(stoneSkyOpen);
      stoneSunlit = inShaft(p) ? towerSunlight(p) : 1.0;
      if (buried) {
        // Near the tone of the joints drawn on the faces (line, below), so a joint reads as one line near and far.
        stoneSunlit = 0.12;
        stoneSkyOpen *= 0.35;
        stoneBounce *= 0.35;
      }
      // The joints read as dark lines a little over a centimetre wide on each stone, widened where a pixel is wider.
      float distanceToJoint = stoneJointDistance(vStoneLocal, vStoneShape, vStoneLook.x, abs(n.y));
      float width = max(0.012, 1.2 * footprint);
      float line = 1.0 - smoothstep(0.3 * width, width, distanceToJoint);
      albedo *= 1.0 - 0.6 * line;
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = mix(surfaceRoughness, 0.9, line);
      csm_FragNormal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
      // A set stone glints once: a light that switches on at once and dies away.
      csm_Emissive = uSunLight * (0.08 * vStoneLook.z) * albedo;
      if (!buried) csm_Emissive += uSunLight * wetGlint(p, n, footprint, vStoneShape.w - vStoneLocal.w, vStoneLook.y);
      }
    }
  }
`;

/** Granite in dressed courses, wet where the tide has been since the work began. */
class StoneMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...stoneUniforms, ...rainUniforms, ...sectionUniforms, ...sunShadowUniforms, ...shaftLightUniforms, ...trialUniforms },
      patchMap: sectionPatchMap(skyPatchMap("vStoneWorld", "stoneSunlit", "stoneSkyOpen", "stoneBounce")),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      color: palette.granite,
      roughness: 0.7,
      metalness: 0,
      dithering: true,
    });
  }
}

/**
 * A stone in the sun's shadow map: placed and moved by the same vertex shader, and dropping the same share of its
 * pixels while it appears, so its shadow fades in with it. three copies the section's planes onto it from the stone's
 * material and draws its back faces.
 */
class StoneDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor(stencil: StencilCount | null = null) {
    super({
      baseMaterial: MeshDepthMaterial,
      vertexShader,
      fragmentShader: /* glsl */ `
        ${showGlsl}
        varying vec4 vStoneLook;
        void main() {
          if (stoneHidden(vStoneLook.w)) discard;
        }
      `,
      uniforms: { ...stoneUniforms, ...sectionUniforms },
      patchMap: sectionPatchMap(),
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      side: BackSide,
      ...stencil,
    });
  }
}

/** Count a stone's faces into the stencil buffer where the section has cut it (scene/stencilCount.ts). */
class StoneBackStencilMaterial extends StoneDepthMaterial {
  constructor() {
    super(countBack);
  }
}

class StoneFrontStencilMaterial extends StoneDepthMaterial {
  constructor() {
    super(countFront);
  }
}

/**
 * Every course in the cap: its bed, its ring joints padded to the same count, and whether it is hollow (the shaft's
 * courses, whose first entry is the bore: inside it nothing is cut, so the stencil count is zero and no cap is drawn).
 */
const capJoints = courses.map(ringJoints);
const jointsPerCourse = Math.max(...capJoints.map((list) => list.length));
const capGlsl = /* glsl */ `
  const int CAP_COURSES = ${courses.length};
  const int CAP_JOINTS = ${jointsPerCourse};
  ${floatArray("capBed", [...courses.map((course) => course.bottom), courses[courses.length - 1]?.top ?? bed.floor])}
  ${floatArray("capJoint", capJoints.flatMap((list) => [...list, ...Array<number>(jointsPerCourse - list.length).fill(1e3)]))}
  ${floatArray("capJointCount", capJoints.map((list) => list.length))}
  ${floatArray("capHollow", courses.map((course) => (course.solid ? 0 : 1)))}
`;

const capVertexShader = /* glsl */ `
  uniform vec3 uSection;
  varying vec3 vCapWorld;
  void main() {
    vec2 along = vec2(uSection.y, -uSection.x);
    vec2 xz = uSection.xy * uSection.z + along * position.x;
    csm_Position = vec3(xz.x, position.y, xz.y);
    csm_Normal = vec3(uSection.x, 0.0, uSection.y);
    vCapWorld = csm_Position;
  }
`;

const capFragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${graniteGlsl}
  ${towerProfileGlsl}
  ${capGlsl}
  ${sectionClosedGlsl}
  ${screenDoorGlsl}
  uniform vec3 uSection;
  uniform vec3 uCutWater;
  varying vec3 vCapWorld;

  float capHash(vec3 key) {
    return fract(sin(dot(key, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  }

  void main() {
    {
      // While the tower closes the cut faces show only where the cut-away half does not (the inverse of the section's
      // dissolve, scene/section.ts), also where a crack between two triangles leaves the stencil count unpaired.
      if (!screenDoorHidden(uSectionClosed)) discard;
      vec3 p = vCapWorld;
      vec2 along = vec2(uSection.y, -uSection.x);
      float s = dot(p.xz, along);
      float rho = abs(s);
      int course = -1;
      for (int i = 0; i < CAP_COURSES; i++) {
        if (p.y >= capBed[i]) course = i;
      }
      float shade = 0.5;
      float line = 0.0;
      float dowelShare = 0.0;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      float footprint = max(length(fwidth(p)), 1e-4);
      float width = max(0.012, 1.2 * footprint);
      if (course >= 0 && p.y <= capBed[CAP_COURSES]) {
        float bedY = capBed[course];
        float topY = capBed[course + 1];
        // The joints inside the course; its last entry is the face at the course's top, which is no joint (below the
        // top the facing ring reaches further out with the profile).
        int count = int(capJointCount[course]);
        int ring = 0;
        float inner = 0.0;
        float outer = capJoint[course * CAP_JOINTS];
        for (int k = 0; k < CAP_JOINTS - 1; k++) {
          if (k >= count - 1) break;
          float r = capJoint[course * CAP_JOINTS + k];
          if (rho >= r) {
            ring = k + 1;
            inner = r;
            outer = capJoint[course * CAP_JOINTS + k + 1];
          }
        }
        bool face = ring >= count - 1;
        // The bore's face is no joint.
        bool bored = capHollow[course] > 0.5 && ring == 1;
        float toJoint = min(p.y - bedY, topY - p.y);
        if (ring > 0 && !bored) toJoint = min(toJoint, rho - inner);
        if (!face) toJoint = min(toJoint, outer - rho);
        // The top two courses carry the gallery's cornice outside the tower's face, against it with an open joint;
        // the deck fills the last course's bore, its centre stone ringed by its slabs (lib/lighthouse/lantern.ts).
        int stone = ring;
        if (course >= CAP_COURSES - 2) {
          float face = towerRadius(p.y);
          if (rho > face) {
            stone = CAP_JOINTS + 1;
            toJoint = min(toJoint, rho - face - ${float(joint)});
          } else {
            toJoint = min(toJoint, face - rho);
          }
          if (course == CAP_COURSES - 1 && ring == 0) {
            stone = rho < ${float(deckBuild.centre)} ? CAP_JOINTS + 2 : CAP_JOINTS + 3;
            toJoint = min(toJoint, abs(rho - ${float(deckBuild.centre)}) - ${float(joint / 2)});
          }
        }
        line = 1.0 - smoothstep(0.3 * width, width, toJoint);
        shade = capHash(vec3(float(course), float(stone), s > 0.0 ? 1.0 : 0.0));

        // Dowels across this course's bed and the next one's: at the middle of every ring, and on the axis where the
        // course has a centre stone.
        for (int side = 0; side < 2; side++) {
          int dowelCourse = course + side;
          if (dowelCourse >= CAP_COURSES) continue;
          float dowelBed = capBed[dowelCourse];
          if (abs(p.y - dowelBed) > ${float(dowel.length / 2)}) continue;
          int dowelCount = int(capJointCount[dowelCourse]);
          bool hollow = capHollow[dowelCourse] > 0.5;
          for (int k = 0; k < CAP_JOINTS; k++) {
            if (k >= dowelCount) break;
            if (k == 0 && hollow) continue;
            float middle = k == 0 ? 0.0 : 0.5 * (capJoint[dowelCourse * CAP_JOINTS + k - 1] + capJoint[dowelCourse * CAP_JOINTS + k]);
            float across = abs(rho - middle) - ${float(dowel.radius)};
            float lengthwise = abs(p.y - dowelBed) - ${float(dowel.length / 2)};
            float edge = max(across, lengthwise);
            dowelShare = max(dowelShare, 1.0 - smoothstep(-0.3 * width, 0.3 * width, edge));
            line = max(line, 1.0 - smoothstep(0.0, 0.6 * width, abs(edge)));
          }
        }
      }
      vec3 albedo;
      float surfaceRoughness;
      vec3 bumped;
      graniteSurface(p, n, footprint, uCutWater, diffuse, shade, 0.0, albedo, surfaceRoughness, bumped);
      albedo *= mix(1.0, 0.62, dowelShare);
      albedo *= 1.0 - 0.6 * line;
      csm_DiffuseColor = vec4(albedo, 1.0);
      csm_Roughness = surfaceRoughness;
      csm_FragNormal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
    }
  }
`;

/**
 * The stones' cut faces: drawn in the section plane wherever the stencil count says the plane is inside a stone,
 * and the count is cleared as it goes. Granite with the course's bed joints, the ring joints and the dowels.
 */
class StoneCapMaterial extends CustomShaderMaterial<typeof MeshStandardMaterial> {
  constructor() {
    super({
      baseMaterial: MeshStandardMaterial,
      vertexShader: capVertexShader,
      fragmentShader: capFragmentShader,
      uniforms: { ...atmosphere, ...handLampUniforms, ...lampUniforms, ...stoneUniforms, ...capUniforms, ...sectionUniforms },
      patchMap: skyPatchMap("vCapWorld"),
      color: palette.granite,
      roughness: 0.7,
      metalness: 0,
      dithering: true,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: NotEqualStencilFunc,
      stencilFail: ReplaceStencilOp,
      stencilZFail: ReplaceStencilOp,
      stencilZPass: ReplaceStencilOp,
    });
  }
}

extend({ StoneMaterial, StoneDepthMaterial, StoneBackStencilMaterial, StoneFrontStencilMaterial, StoneCapMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    stoneMaterial: ThreeElement<typeof StoneMaterial>;
    stoneDepthMaterial: ThreeElement<typeof StoneDepthMaterial>;
    stoneBackStencilMaterial: ThreeElement<typeof StoneBackStencilMaterial>;
    stoneFrontStencilMaterial: ThreeElement<typeof StoneFrontStencilMaterial>;
    stoneCapMaterial: ThreeElement<typeof StoneCapMaterial>;
  }
}

/** A quad in the section plane over the whole masonry: x is the position along the plane, y the height. */
function createCapQuad(): BufferGeometry {
  const reach = bed.radius + 1;
  const low = bed.floor - 0.1;
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute([-reach, low, 0, reach, low, 0, reach, masonryTop, 0, -reach, masonryTop, 0], 3),
  );
  geometry.setAttribute("normal", new Float32BufferAttribute(new Array<number>(12).fill(0), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

/** Every stone of the tower, its arrivals driven by the story position, and the stones' faces in the section. */
export function Courses() {
  const [groups] = useState(createGroups);
  const [capQuad] = useState(createCapQuad);

  const lastClosing = useRef(Number.NaN);
  const jumps = useRef(0);

  const full = useRef<Group3>(null);
  const cut = useRef<Group3>(null);

  useFrame(() => {
    const position = store.story.position;
    const open = sectionOffset(position) < 20;
    if (full.current) full.current.visible = !trial.cut;
    if (cut.current) cut.current.visible = trial.cut && open;
    stoneUniforms.uStory.value = position;
    const { interaction } = store;
    const closing = closingShown(closingProgress(position, interaction.stone), store.motion === "still");
    // The moment of setting is when the stone reaches its seat in view, not when the page opens on it or jumps past it.
    const jumped = store.jump.count !== jumps.current;
    jumps.current = store.jump.count;
    if (closing >= 1 && lastClosing.current < 1) interaction.stoneSetAt = store.clock.time;
    if (closing < 1 || jumped) interaction.stoneSetAt = Number.NaN;
    lastClosing.current = closing;
    stoneUniforms.uClosing.value = closing;
    const sinceSet = store.clock.time - interaction.stoneSetAt;
    stoneUniforms.uClosingGlint.value = sinceSet >= 0 ? Math.exp(-sinceSet / closingSet.glintSeconds) : 0;
    rockWater(position, store.tide, bedCutEnd, stoneUniforms.uStoneWater.value);
    rainUniforms.uRainWet.value = rainWetness(position);
    rockWater(position, store.tide, Infinity, capUniforms.uCutWater.value);
  });

  return (
    <>
      {groups.map((group) => (
        <group key={group.key}>
          <instancedMesh args={[group.geometry, undefined, group.count]} frustumCulled={false} castShadow receiveShadow>
            <stoneMaterial />
            <stoneDepthMaterial attach="customDepthMaterial" />
          </instancedMesh>
        </group>
      ))}
      <group ref={full}>
        {groups.map((group) => (
          <group key={group.key}>
            <instancedMesh args={[group.geometry, undefined, group.count]} frustumCulled={false} renderOrder={1}>
              <stoneBackStencilMaterial />
            </instancedMesh>
            <instancedMesh args={[group.insideOut, undefined, group.count]} frustumCulled={false} renderOrder={1}>
              <stoneFrontStencilMaterial />
            </instancedMesh>
          </group>
        ))}
      </group>
      <group ref={cut}>
        {groups.map((group) =>
          group.cut && group.cutInsideOut ? (
            <group key={group.key}>
              <instancedMesh args={[group.cut, undefined, group.cutCount]} frustumCulled={false} renderOrder={1}>
                <stoneBackStencilMaterial />
              </instancedMesh>
              <instancedMesh args={[group.cutInsideOut, undefined, group.cutCount]} frustumCulled={false} renderOrder={1}>
                <stoneFrontStencilMaterial />
              </instancedMesh>
            </group>
          ) : null,
        )}
      </group>
      <mesh geometry={capQuad} frustumCulled={false} renderOrder={2} receiveShadow>
        <stoneCapMaterial />
      </mesh>
    </>
  );
}

