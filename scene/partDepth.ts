import { BackSide, BufferAttribute, DoubleSide, MeshDepthMaterial, Plane, Vector3, type BufferGeometry, type IUniform } from "three";
import CustomShaderMaterial from "three-custom-shader-material/vanilla";
import { float } from "@/lib/lighthouse/glsl";
import { ironArrival } from "@/scene/direction";
import { sectionPatchMap, sectionPlanes, sectionUniforms } from "@/scene/section";
import type { StencilCount } from "@/scene/stencilCount";
import { screenDoorGlsl } from "@/scene/tower/screenDoor";

/**
 * One program for everything that draws a part without its look: into the sun's shadow map, and into the stencil where the
 * section counts its faces. A program costs a first visitor about half a second, so the parts share this one instead of
 * each bringing its own: the iron, the boards, the furniture, the top's granite and metal, the crane and the weight. A part
 * is placed as its own material places it: it arrives in the span aSpan names (scene/direction.ts ironArrival), hangs by
 * aHang from uHangLift, and shows by the screen-door in the share of its arrival and of uPartShown.
 */
const vertexShader = /* glsl */ `
  attribute vec2 aSpan;
  attribute float aHang;
  uniform float uStory;
  uniform float uHangLift;
  varying float vPartShown;
  void main() {
    float t = clamp((uStory - aSpan.x) / max(aSpan.y - aSpan.x, 1e-5), 0.0, 1.0);
    float rest = 1.0 - t;
    vec3 world = position + vec3(0.0, ${float(ironArrival.drop)} * rest * rest * rest + aHang * uHangLift, 0.0);
    // Before its window a part is gathered into a point under the reef, where it draws nothing.
    if (uStory < aSpan.x) world = vec3(0.0, -50.0, 0.0);
    csm_Position = world;
    vPartShown = smoothstep(0.0, ${float(ironArrival.showShare)}, t);
  }
`;

const fragmentShader = /* glsl */ `
  ${screenDoorGlsl}
  uniform float uPartShown;
  varying float vPartShown;
  void main() {
    if (screenDoorHidden(vPartShown) || screenDoorHidden(uPartShown)) discard;
  }
`;

/**
 * The planes of a part nothing cuts, for its own material: one, so far up that it cuts nothing, since the number of planes
 * is part of a program.
 */
export const uncut = [new Plane(new Vector3(0, -1, 0), 1e4)];

type Uniform = IUniform<number>;

export type PartDepth = {
  /** The story position the part arrives by; without it the part stands where it is. */
  uStory?: Uniform;
  uHangLift?: Uniform;
  uPartShown?: Uniform;
  /** Whether the section cuts it and closes over it (scene/section.ts); its planes three takes from the part's own material. */
  cut: boolean;
  /** Whether the part is thin and drawn from both sides. */
  thin?: boolean;
};

export class PartDepthMaterial extends CustomShaderMaterial<typeof MeshDepthMaterial> {
  constructor({ uStory = { value: 1 }, uHangLift = { value: 0 }, uPartShown = { value: 1 }, cut, thin = false }: PartDepth, stencil: StencilCount | null = null) {
    super({
      baseMaterial: MeshDepthMaterial,
      vertexShader,
      fragmentShader,
      uniforms: { uStory, uHangLift, uPartShown, uSectionClosed: cut ? sectionUniforms.uSectionClosed : { value: 0 } },
      patchMap: sectionPatchMap(),
      clippingPlanes: cut ? sectionPlanes : uncut,
      clipShadows: true,
      ...(stencil ?? { side: thin ? DoubleSide : BackSide }),
    });
  }
}

/** aSpan for a geometry whose parts stand where they are: an arrival long over. */
export function standing(geometry: BufferGeometry): BufferGeometry {
  const { count } = geometry.getAttribute("position");
  geometry.setAttribute("aSpan", new BufferAttribute(new Float32Array(count * 2), 2));
  return geometry;
}
