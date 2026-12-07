"use client";

import { useRef, useState } from "react";
import { extend, useFrame, type ThreeElement } from "@react-three/fiber";
import {
  AlwaysStencilFunc,
  BackSide,
  BufferGeometry,
  DecrementWrapStencilOp,
  Float32BufferAttribute,
  FrontSide,
  IncrementWrapStencilOp,
  InstancedBufferAttribute,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  Vector3,
  type IUniform,
  type Side,
} from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { arrivalSet, arrivalStart, closingProgress, closingShown } from "@/lib/build";
import { float, floatArray } from "@/lib/lighthouse/glsl";
import { noiseGlsl } from "@/lib/lighthouse/noise";
import {
  bed,
  closingStone,
  courses,
  dovetail,
  dowel,
  joint,
  masonryTop,
  ringJoints,
  ringMiddle,
  solidCourses,
  stones,
  towerGlsl,
  type Stone,
} from "@/lib/lighthouse/tower";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { bedCutEnd, closingSet } from "@/scene/direction";
import { graniteGlsl, rockWater } from "@/scene/reef/rock";
import { sectionPlanes, sectionUniforms } from "@/scene/section";
import { atmosphere, skyGlsl } from "@/scene/sky/atmosphere";
import { skyPatchMap } from "@/scene/sky/skyLight";
import { createCentreStone, createRingStone } from "@/scene/tower/stoneGeometry";

/**
 * The courses: every stone of the tower, instanced, one template per kind of stone and tenon direction. The vertex
 * shader places each stone from the model (towerGlsl stonePoint) and moves it through its arrival from the story
 * position (lib/build.ts), so the build costs no work per frame and plays backwards exactly. The section cuts the
 * stones; their cut faces are capped through the stencil buffer: each stone counts its back faces up and its front
 * faces down, and the cap is drawn where the count is not zero, with the model's joints and dowels.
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
    const outerHalf = stone.kind === "facing" ? 100 : stone.outer - middle;
    stone2.set([kindIndex[stone.kind], seedOf(stone.id), stone.id === closingStone.id ? 1 : 0, outerHalf], i * 4);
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

type Group = { key: string; geometry: BufferGeometry; count: number };

function createGroups(): Group[] {
  const pick = (kind: Stone["kind"], tenon?: number) =>
    // The shaft's stones are drawn from phase 3, step 2.
    stones.filter((stone) => stone.course < solidCourses && stone.kind === kind && (tenon === undefined || stone.tenon === tenon));
  const templates: [string, BufferGeometry, Stone[]][] = [
    ["centre", createCentreStone(), pick("centre")],
    ["ring", createRingStone(false, false), pick("ring", 1)],
    ["ring mirrored", createRingStone(false, true), pick("ring", -1)],
    ["facing", createRingStone(true, false), pick("facing", 1)],
    ["facing mirrored", createRingStone(true, true), pick("facing", -1)],
  ];
  return templates.map(([key, geometry, group]) => ({ key, geometry: withStones(geometry, group), count: group.length }));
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
  varying vec3 vStoneLocal;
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
    csm_Normal = normalize(n);

    // Where the point lies in the stone's own plan (its tenon at the end): along its ring's middle circle from the
    // start of its span, and outward from that circle; for the centre stone, across its face.
    float height = aStone1.z;
    if (kind < 0.5) {
      float radius = point.z * (aStone1.x - ${float(joint / 2)});
      vStoneLocal = vec3(point.x * radius, point.y * radius, aTemplate.y * height);
      vStoneShape = vec4(aStone1.x - ${float(joint / 2)}, 0.0, 0.0, height);
    } else {
      float middleRadius = aStone1.x;
      vStoneLocal = vec3(point.x * aStone0.z * middleRadius + point.y, length(seat.xz) - middleRadius, aTemplate.y * height);
      vStoneShape = vec4(aStone0.z * middleRadius, middleRadius - aStone0.w, aStone2.w, height);
    }
    float glint = aStone2.z > 0.5 ? uClosingGlint : uStory >= aArrival.y ? exp(-(uStory - aArrival.y) / ${float(glintDecay)}) : 0.0;
    vStoneLook = vec4(kind, aStone2.y, glint, placed.w);
    vStoneWorld = (modelMatrix * vec4(csm_Position, 1.0)).xyz;
  }
`;

/** The screen-door: a stone that is only partly shown keeps this share of its pixels, the same at front and back. */
const showGlsl = /* glsl */ `
  bool stoneHidden(float shown) {
    if (shown >= 1.0) return false;
    float threshold = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    return threshold >= shown;
  }
`;

const { neck, head, depth } = dovetail;

const fragmentShader = /* glsl */ `
  ${noiseGlsl}
  ${skyGlsl}
  ${graniteGlsl}
  ${showGlsl}
  uniform vec3 uStoneWater;
  varying vec3 vStoneWorld;
  varying vec3 vStoneLocal;
  varying vec4 vStoneShape;
  varying vec4 vStoneLook;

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
  // plan, dovetails included; on the sides to the courses' bed joints and to the stone's vertical edges.
  float stoneJointDistance(vec3 local, vec4 shape, float kind, float up) {
    float bedJoint = min(local.z, shape.w - local.z);
    if (kind < 0.5) return up > 0.5 ? shape.x - length(local.xy) : bedJoint;
    vec2 p = local.xy;
    float span = shape.x;
    vec2 n2 = vec2(0.0, ${float(neck / 2)});
    vec2 h2 = vec2(${float(depth)}, ${float(head / 2)});
    if (up > 0.5) {
      float body = stoneBox(p, vec2(0.0, -shape.y), vec2(span, shape.z));
      float mortise = stoneQuad(p, vec2(0.0, -n2.y), vec2(h2.x, -h2.y), h2, n2);
      float tenon = stoneQuad(p - vec2(span, 0.0), vec2(0.0, -n2.y), vec2(h2.x, -h2.y), h2, n2);
      return -min(max(body, -mortise), tenon);
    }
    float corner = min(min(length(p - vec2(0.0, -shape.y)), length(p - vec2(span, -shape.y))),
      min(length(p - vec2(0.0, shape.z)), length(p - vec2(span, shape.z))));
    corner = min(corner, min(min(length(p - vec2(0.0, -n2.y)), length(p - n2)), min(length(p - vec2(h2.x, -h2.y)), length(p - h2))));
    vec2 q = p - vec2(span, 0.0);
    corner = min(corner, min(min(length(q - vec2(0.0, -n2.y)), length(q - n2)), min(length(q - vec2(h2.x, -h2.y)), length(q - h2))));
    return min(corner, bedJoint);
  }

  void main() {
    {
      if (stoneHidden(vStoneLook.w)) discard;
      vec3 p = vStoneWorld;
      vec3 n = inverseTransformDirection(normalize(vNormal), viewMatrix);
      float footprint = max(length(fwidth(p)), 1e-4);
      vec3 albedo;
      float surfaceRoughness;
      vec3 bumped;
      graniteSurface(p, n, footprint, uStoneWater, diffuse, vStoneLook.y, 1.0, albedo, surfaceRoughness, bumped);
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
      uniforms: { ...atmosphere, ...stoneUniforms },
      patchMap: skyPatchMap("vStoneWorld"),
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
  constructor() {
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
      uniforms: stoneUniforms,
      clippingPlanes: sectionPlanes,
      clipShadows: true,
      side: BackSide,
    });
  }
}

/** Counts a stone's faces into the stencil buffer where the section has cut it: back faces up, front faces down. */
class StoneStencilMaterial extends CustomShaderMaterial<typeof MeshBasicMaterial> {
  constructor(side: Side) {
    super({
      baseMaterial: MeshBasicMaterial,
      vertexShader,
      fragmentShader: /* glsl */ `
        ${showGlsl}
        varying vec4 vStoneLook;
        void main() {
          if (stoneHidden(vStoneLook.w)) discard;
        }
      `,
      uniforms: stoneUniforms,
      clippingPlanes: sectionPlanes,
      side,
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
      stencilWrite: true,
      stencilFunc: AlwaysStencilFunc,
      stencilZPass: side === BackSide ? IncrementWrapStencilOp : DecrementWrapStencilOp,
    });
  }
}

class StoneBackStencilMaterial extends StoneStencilMaterial {
  constructor() {
    super(BackSide);
  }
}

class StoneFrontStencilMaterial extends StoneStencilMaterial {
  constructor() {
    super(FrontSide);
  }
}

/** The solid courses in the cap: their beds, and per course its ring joints padded to the same count. */
const capCourses = courses.filter((course) => course.solid);
const capJoints = capCourses.map(ringJoints);
const jointsPerCourse = Math.max(...capJoints.map((list) => list.length));
const capGlsl = /* glsl */ `
  const int CAP_COURSES = ${capCourses.length};
  const int CAP_JOINTS = ${jointsPerCourse};
  ${floatArray("capBed", [...capCourses.map((course) => course.bottom), capCourses[capCourses.length - 1]?.top ?? bed.floor])}
  ${floatArray("capJoint", capJoints.flatMap((list) => [...list, ...Array<number>(jointsPerCourse - list.length).fill(1e3)]))}
  ${floatArray("capJointCount", capJoints.map((list) => list.length))}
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
  ${capGlsl}
  uniform vec3 uSection;
  uniform vec3 uCutWater;
  varying vec3 vCapWorld;

  float capHash(vec3 key) {
    return fract(sin(dot(key, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  }

  void main() {
    {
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
        float toJoint = min(p.y - bedY, topY - p.y);
        if (ring > 0) toJoint = min(toJoint, rho - inner);
        if (!face) toJoint = min(toJoint, outer - rho);
        line = 1.0 - smoothstep(0.3 * width, width, toJoint);
        shade = capHash(vec3(float(course), float(ring), s > 0.0 ? 1.0 : 0.0));

        // Dowels across this course's bed and the next one's: at the middle of every ring, and on the axis.
        for (int side = 0; side < 2; side++) {
          int dowelCourse = course + side;
          if (dowelCourse >= CAP_COURSES) continue;
          float dowelBed = capBed[dowelCourse];
          if (abs(p.y - dowelBed) > ${float(dowel.length / 2)}) continue;
          int dowelCount = int(capJointCount[dowelCourse]);
          for (int k = 0; k < CAP_JOINTS; k++) {
            if (k >= dowelCount) break;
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
      uniforms: { ...atmosphere, ...stoneUniforms, ...capUniforms, ...sectionUniforms },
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

  useFrame(() => {
    const position = store.story.position;
    stoneUniforms.uStory.value = position;
    const { interaction } = store;
    const closing = closingShown(closingProgress(position, interaction.stone), store.motion === "still");
    // The moment of setting is when the stone reaches its seat in view, not when the page opens on it already set.
    if (closing >= 1 && lastClosing.current < 1) interaction.stoneSetAt = store.clock.time;
    if (closing < 1) interaction.stoneSetAt = Number.NaN;
    lastClosing.current = closing;
    stoneUniforms.uClosing.value = closing;
    const sinceSet = store.clock.time - interaction.stoneSetAt;
    stoneUniforms.uClosingGlint.value = sinceSet >= 0 ? Math.exp(-sinceSet / closingSet.glintSeconds) : 0;
    rockWater(position, store.tide, bedCutEnd, stoneUniforms.uStoneWater.value);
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
          <instancedMesh args={[group.geometry, undefined, group.count]} frustumCulled={false} renderOrder={1}>
            <stoneBackStencilMaterial />
          </instancedMesh>
          <instancedMesh args={[group.geometry, undefined, group.count]} frustumCulled={false} renderOrder={1}>
            <stoneFrontStencilMaterial />
          </instancedMesh>
        </group>
      ))}
      <mesh geometry={capQuad} frustumCulled={false} renderOrder={2} receiveShadow>
        <stoneCapMaterial />
      </mesh>
    </>
  );
}

