import {
  BackSide,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  HalfFloatType,
  InstancedMesh,
  Mesh,
  Points,
  Vector4,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";

/**
 * The scene's programs, stage by stage (scene/Readiness.tsx): Direct3D's compiler and the driver take seconds for all of
 * them, so the page opens on those its place needs and the others follow behind the running scene, each stage compiled first
 * and then drawn once out of sight. Seen on the owner's computer: a program that first draws while the driver still has
 * others in the making holds up the browser's one graphics thread, for seconds in which everything on the page stands still;
 * and so does now and then the first draw of a heavy program, whenever it comes, so those draw before the page opens.
 */

/** Everything that draws with one material. */
export type Part = {
  /** The story position from which the part can show (scene/direction.ts partNeeded); -Infinity for what always does. */
  needed: number;
  /** Its program follows the light inside the shaft (scene/tower/shaftLight.ts), many times the work of the others. */
  heavy: boolean;
  material: Material | Material[];
  objects: (Mesh | Points)[];
};

/** What the programs are compiled for and draw to. */
export type Rig = {
  gl: WebGLRenderer;
  scene: Scene;
  camera: Camera;
  /** The tier's shadow map in pixels, for which every caster's depth material has a program of its own; 0 without one. */
  shadowMapSize: number;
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

function isHeavy(material: Material | Material[]): boolean {
  if (!("uniforms" in material)) return false;
  const { uniforms } = material;
  return typeof uniforms === "object" && uniforms !== null && "uShaftRayGroups" in uniforms;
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
    } else parts.set(material, { needed, heavy: isHeavy(material), material, objects: [object] });
  });
  return [...parts.values()].sort((a, b) => a.needed - b.needed);
}

/** What a part that is not ready is taken off, so neither the camera nor the shadow map sees it. */
const drawnLayer = 0;

export function hideParts(parts: readonly Part[]): void {
  for (const { objects } of parts) for (const object of objects) object.layers.disable(drawnLayer);
}

export function showParts({ scene, shadowMapSize }: Rig, parts: readonly Part[]): void {
  for (const { objects } of parts) for (const object of objects) object.layers.enable(drawnLayer);
  if (shadowMapSize === 0) return;
  for (const light of shadowLights(scene)) light.shadow.needsUpdate = true;
}

function shadowLights(scene: Scene): DirectionalLight[] {
  const lights: DirectionalLight[] = [];
  scene.traverse((object) => {
    if (object instanceof DirectionalLight && object.castShadow) lights.push(object);
  });
  return lights;
}

/** The side three draws into the shadow map for each side of a material (WebGLShadowMap). */
const shadowSide = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide } as const;

/**
 * The shadow casters with their depth materials as the shadow map will use them: three copies the side and the clipping
 * planes from each caster's material, and draws into a render target.
 */
function castersOf(parts: readonly Part[]): Group {
  const casters = new Group();
  for (const { material, objects } of parts) {
    if (Array.isArray(material)) continue;
    for (const object of objects) {
      const depth: Material | undefined = object.customDepthMaterial;
      if (!(object instanceof Mesh) || !object.castShadow || !depth) continue;
      depth.side = material.shadowSide ?? shadowSide[material.side];
      depth.clippingPlanes = material.clippingPlanes;
      depth.clipShadows = material.clipShadows;
      depth.clipIntersection = material.clipIntersection;
      casters.add(object instanceof InstancedMesh ? new InstancedMesh(object.geometry, depth, object.count) : new Mesh(object.geometry, depth));
    }
  }
  return casters;
}

/**
 * The HDR chain while it stands (scene/Post.tsx): the buffer the scene draws into, and what draws over the whole screen, and
 * onto what. Without it the scene draws to the canvas.
 */
export const chainPrograms: { buffer: WebGLRenderTarget | null; passes: { material: Material; surface: Surface }[] } = { buffer: null, passes: [] };

export const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

/** Milliseconds of a frame that building the shaders' text may take: before the page opens, and behind the running scene. */
const buildingShare = { opening: 30, open: 4 } as const;

/**
 * Compiles the parts' programs, and while the page is `opening` the chain's, without blocking the main thread where the
 * browser compiles in parallel, for the surface they will draw to: compileAsync creates the programs at once, so the target
 * only needs to be set while it is called. Done once every one of them is ready. Of the parts `ahead` of their stage only what
 * draws in the frame is compiled, not what draws into the shadow map.
 */
export async function compileParts({ gl, scene, camera, shadowMapSize }: Rig, parts: readonly Part[], ahead: readonly Part[], opening: boolean): Promise<void> {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const compile = (objects: Object3D, lights: Scene | null, surface: Surface) => {
    const previous = gl.getRenderTarget();
    gl.setRenderTarget(surface === "target" ? target : null);
    const compiled = gl.compileAsync(objects, camera, lights);
    gl.setRenderTarget(previous);
    return compiled;
  };
  const compiling: Promise<unknown>[] = [];
  if (opening) {
    // The chain's passes draw a triangle over the screen, without the scene's lights.
    const triangle = new BufferGeometry();
    triangle.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    triangle.setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    compiling.push(...chainPrograms.passes.map(({ material, surface }) => compile(new Mesh(triangle, material), null, surface)));
  }
  const surface = chainPrograms.buffer ? "target" : "screen";
  const share = opening ? buildingShare.opening : buildingShare.open;
  let started = performance.now();
  for (const part of [...parts, ...ahead]) {
    if (performance.now() - started > share) {
      await nextFrame();
      started = performance.now();
    }
    compiling.push(...part.objects.map((object) => compile(object, scene, surface)));
    if (shadowMapSize > 0 && !ahead.includes(part)) compiling.push(compile(castersOf([part]), scene, "target"));
  }
  await Promise.all(compiling);
  target.dispose();
}

/** Waits until the graphics card has done everything asked of it so far, without holding the main thread up. */
export function finished(gl: WebGLRenderer): Promise<void> {
  const context = gl.getContext();
  const fence = context instanceof WebGL2RenderingContext ? context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
  return new Promise((resolve) => {
    if (!fence || !(context instanceof WebGL2RenderingContext)) {
      resolve();
      return;
    }
    context.flush();
    const poll = () => {
      if (!context.isContextLost() && context.getSyncParameter(fence, context.SYNC_STATUS) !== context.SIGNALED) {
        window.setTimeout(poll, 4);
        return;
      }
      context.deleteSync(fence);
      resolve();
    };
    window.setTimeout(poll, 0);
  });
}

/** The program three has given a material, to tell what draws with the same one. */
function programOf(gl: WebGLRenderer, material: Material | Material[]): unknown {
  const properties = gl.properties.get(material);
  return typeof properties === "object" && properties !== null && "currentProgram" in properties ? properties.currentProgram : material;
}

/** The corner of the surface the first draws go to, in pixels: the frame's own drawing clears it. */
const corner = 16;

/**
 * Draws some of the scene's objects alone into a corner of the surface they will draw to, also those hidden until their
 * chapter, and with `shadows` into the shadow map, which is then drawn anew with everything in the next frame. The scene is
 * left as it was, so it can run between a frame's state and its drawing.
 */
function drawAlone({ gl, scene, camera, shadowMapSize }: Rig, objects: ReadonlySet<Object3D>, shadows: boolean): void {
  const { buffer } = chainPrograms;
  const restore: (() => void)[] = [];
  scene.traverse((object) => {
    const { visible, frustumCulled } = object;
    const { mask } = object.layers;
    restore.push(() => {
      object.visible = visible;
      object.frustumCulled = frustumCulled;
      object.layers.mask = mask;
    });
    object.visible = true;
    object.frustumCulled = false;
    if (!(object instanceof Mesh || object instanceof Points)) return;
    if (objects.has(object)) object.layers.enable(drawnLayer);
    else object.layers.disable(drawnLayer);
  });
  for (const { shadow } of shadowLights(scene)) {
    const due = shadow.needsUpdate;
    shadow.autoUpdate = false;
    shadow.needsUpdate = shadows;
    if (shadows) shadow.mapSize.set(shadowMapSize, shadowMapSize);
    restore.push(() => {
      shadow.needsUpdate = due || shadows;
    });
  }
  const previous = gl.getRenderTarget();
  const viewport = new Vector4();
  if (buffer) {
    viewport.copy(buffer.viewport);
    buffer.viewport.set(0, 0, corner, corner);
    gl.setRenderTarget(buffer);
  } else {
    gl.setRenderTarget(null);
    gl.getViewport(viewport);
    gl.setViewport(0, 0, corner, corner);
  }
  try {
    gl.render(scene, camera);
  } finally {
    if (buffer) buffer.viewport.copy(viewport);
    else gl.setViewport(viewport);
    gl.setRenderTarget(previous);
    for (const undo of restore) undo();
  }
}

/**
 * The first draws of parts whose programs are ready, one a program, what draws in the frame before what draws into the
 * shadow map: to be made one by one, each waited for (finished), so the browser's graphics thread is free between them. The
 * parts `ahead` of their stage draw only in the frame, and not again with their stage (`drawn`).
 */
export function firstDraws(rig: Rig, parts: readonly Part[], ahead: readonly Part[], drawn: Set<Object3D>): (() => void)[] {
  const drawing = new Map<unknown, Set<Object3D>>();
  const casting = new Map<unknown, Set<Object3D>>();
  const add = (to: Map<unknown, Set<Object3D>>, material: Material | Material[], object: Object3D) => {
    const program = programOf(rig.gl, material);
    const objects = to.get(program);
    if (objects) objects.add(object);
    else to.set(program, new Set([object]));
  };
  for (const { material, objects } of [...parts, ...ahead]) {
    for (const object of objects) {
      if (drawn.has(object)) continue;
      drawn.add(object);
      add(drawing, material, object);
    }
  }
  for (const { objects } of parts) {
    for (const object of objects) {
      if (rig.shadowMapSize > 0 && object.castShadow && object.customDepthMaterial) add(casting, object.customDepthMaterial, object);
    }
  }
  return [
    ...[...drawing.values()].map((objects) => () => drawAlone(rig, objects, false)),
    ...[...casting.values()].map((objects) => () => drawAlone(rig, objects, true)),
  ];
}
