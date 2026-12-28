import {
  BackSide,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  HalfFloatType,
  InstancedMesh,
  Mesh,
  Points,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";

/**
 * The scene's programs, part by part (scene/Readiness.tsx): Direct3D's compiler takes seconds for all of them, so the
 * page opens on those its place needs and the others follow behind it. Until a part's programs are ready its meshes are
 * taken off the camera's layer: a mesh drawn earlier would stall that frame until its program is linked.
 */
export type Part = {
  /** The story position from which the part can show (scene/direction.ts partNeeded); -Infinity for what always does. */
  needed: number;
  material: Material | Material[];
  objects: (Mesh | Points)[];
};

/** A program's key includes whether it draws into a render target, where three turns tone mapping off and keeps the output linear. */
type Surface = "target" | "screen";

/** Where a mesh stands under a group that names when it is needed (scene/Scene.tsx Needed). */
function neededFrom(object: Object3D): number {
  for (let at: Object3D | null = object; at; at = at.parent) {
    const needed: unknown = at.userData.needed;
    if (typeof needed === "number") return needed;
  }
  return -Infinity;
}

/** Everything the scene draws, one part a material, in the order the story needs them. */
export function sceneParts(scene: Scene): Part[] {
  const parts = new Map<Material | Material[], Part>();
  scene.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof Points)) return;
    const material: Material | Material[] = object.material;
    const needed = neededFrom(object);
    const part = parts.get(material);
    if (part) {
      part.objects.push(object);
      part.needed = Math.min(part.needed, needed);
    } else parts.set(material, { needed, material, objects: [object] });
  });
  return [...parts.values()].sort((a, b) => a.needed - b.needed);
}

const drawnLayer = 0;

export function hidePart(part: Part): void {
  for (const object of part.objects) object.layers.disable(drawnLayer);
}

export function showPart(part: Part): void {
  for (const object of part.objects) object.layers.enable(drawnLayer);
}

/** The side three draws into the shadow map for each side of a material (WebGLShadowMap). */
const shadowSide = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide } as const;

/**
 * A part's shadow casters with their depth materials as the shadow map will use them: three copies the side and the
 * clipping planes from each caster's material, and draws into a render target.
 */
function castersOf(part: Part): Group {
  const casters = new Group();
  const { material } = part;
  if (Array.isArray(material)) return casters;
  for (const object of part.objects) {
    const depth: Material | undefined = object.customDepthMaterial;
    if (!(object instanceof Mesh) || !object.castShadow || !depth) continue;
    depth.side = material.shadowSide ?? shadowSide[material.side];
    depth.clippingPlanes = material.clippingPlanes;
    depth.clipShadows = material.clipShadows;
    depth.clipIntersection = material.clipIntersection;
    casters.add(object instanceof InstancedMesh ? new InstancedMesh(object.geometry, depth, object.count) : new Mesh(object.geometry, depth));
  }
  return casters;
}

/** What the HDR chain draws over the whole screen, and onto what, while the chain stands (scene/Post.tsx). */
export const screenPasses: { material: Material; surface: Surface }[] = [];

/** Compiles without blocking the main thread where the browser compiles in parallel, for the surface that will be drawn to. */
export class Compiler {
  private readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });

  constructor(
    private readonly gl: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: Camera,
    /** The scene draws into the HDR chain's buffer (scene/Post.tsx), or to the canvas. */
    private readonly surface: Surface,
    /** The tier draws a shadow map, for which every caster's depth material has a program of its own. */
    private readonly shadows: boolean,
  ) {}

  /** compileAsync creates the programs at once, so the target only needs to be set while it is called. */
  private compile(objects: Object3D, lights: Scene | null, surface: Surface): Promise<unknown> {
    const previous = this.gl.getRenderTarget();
    this.gl.setRenderTarget(surface === "target" ? this.target : null);
    const compiled = this.gl.compileAsync(objects, this.camera, lights);
    this.gl.setRenderTarget(previous);
    return compiled;
  }

  part(part: Part): Promise<unknown> {
    const compiled = part.objects.map((object) => this.compile(object, this.scene, this.surface));
    if (this.shadows) compiled.push(this.compile(castersOf(part), this.scene, "target"));
    return Promise.all(compiled);
  }

  /** The chain's passes, drawn without the scene's lights: compiled at their first use they would hold that frame up. */
  passes(): Promise<unknown> {
    const triangle = new BufferGeometry();
    triangle.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    triangle.setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    return Promise.all(screenPasses.map(({ material, surface }) => this.compile(new Mesh(triangle, material), null, surface)));
  }

  dispose(): void {
    this.target.dispose();
  }
}
