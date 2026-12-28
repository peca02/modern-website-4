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
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";

/**
 * The scene's programs, all made ready before the page opens (scene/Readiness.tsx): compiled first, then each drawn once out
 * of sight. A graphics driver finishes a program only when it first draws, on the browser's one graphics thread: up to
 * seconds in which everything on the page stands still. Drawn first in the middle of the story, that is a stall.
 */

/** A program's key includes whether it draws into a render target, where three turns tone mapping off and keeps the output linear. */
type Surface = "target" | "screen";

/** Everything that draws with one material. */
type Part = { material: Material | Material[]; objects: (Mesh | Points)[] };

function sceneParts(scene: Scene): Part[] {
  const parts = new Map<Material | Material[], Part>();
  scene.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof Points)) return;
    const material: Material | Material[] = object.material;
    const part = parts.get(material);
    if (part) part.objects.push(object);
    else parts.set(material, { material, objects: [object] });
  });
  return [...parts.values()];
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

/**
 * Compiles every program without blocking the main thread where the browser compiles in parallel, for the surface it will
 * draw to: compileAsync creates the programs at once, so the target only needs to be set while it is called. `shadows`: the
 * tier draws a shadow map, for which every caster's depth material has a program of its own.
 */
export async function compilePrograms(gl: WebGLRenderer, scene: Scene, camera: Camera, shadows: boolean): Promise<void> {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const compile = (objects: Object3D, lights: Scene | null, surface: Surface) => {
    const previous = gl.getRenderTarget();
    gl.setRenderTarget(surface === "target" ? target : null);
    const compiled = gl.compileAsync(objects, camera, lights);
    gl.setRenderTarget(previous);
    return compiled;
  };
  // The chain's passes draw a triangle over the screen, without the scene's lights.
  const triangle = new BufferGeometry();
  triangle.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  triangle.setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const compiling = chainPrograms.passes.map(({ material, surface }) => compile(new Mesh(triangle, material), null, surface));
  compiling.push(compile(scene, scene, chainPrograms.buffer ? "target" : "screen"));
  if (shadows) compiling.push(compile(castersOf(sceneParts(scene)), scene, "target"));
  await Promise.all(compiling);
  target.dispose();
}

/** Waits until the graphics card has done everything asked of it so far, without holding the main thread up. */
function finished(gl: WebGLRenderer): Promise<void> {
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

/** The program three has given a material, to tell whether another drew with it before. */
function programOf(gl: WebGLRenderer, { material }: Part): unknown {
  const properties = gl.properties.get(material);
  return typeof properties === "object" && properties !== null && "currentProgram" in properties ? properties.currentProgram : material;
}

/** The corner of the surface the first draws go to, in pixels: they are never seen. */
const corner = 16;

/**
 * Draws every part of the scene once, out of sight, also those hidden until their chapter, onto the surface and into the
 * shadow map they will draw to: one part at a time, each program's first draw waited for, so the browser's graphics thread is
 * free between them.
 */
export async function drawOnce(gl: WebGLRenderer, scene: Scene, camera: Camera, shadowMapSize: number, drew: (material: Material | Material[], ms: number) => void): Promise<void> {
  const parts = sceneParts(scene);
  const { buffer } = chainPrograms;
  const objects = parts.flatMap((part) => part.objects);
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
  });
  const viewport = buffer?.viewport.clone();
  const drawn = new Set<unknown>();
  try {
    for (const object of objects) object.layers.disableAll();
    buffer?.viewport.set(0, 0, corner, corner);
    for (const part of parts) {
      const start = performance.now();
      for (const object of part.objects) object.layers.enable(0);
      if (shadowMapSize > 0) {
        scene.traverse((object) => {
          if (!(object instanceof DirectionalLight) || !object.castShadow) return;
          object.shadow.mapSize.set(shadowMapSize, shadowMapSize);
          object.shadow.needsUpdate = true;
        });
      }
      gl.setRenderTarget(buffer);
      gl.render(scene, camera);
      gl.setRenderTarget(null);
      for (const object of part.objects) object.layers.disableAll();
      const program = programOf(gl, part);
      if (drawn.has(program)) continue;
      drawn.add(program);
      await finished(gl);
      drew(part.material, performance.now() - start);
    }
    await finished(gl);
  } finally {
    for (const undo of restore) undo();
    if (buffer && viewport) buffer.viewport.copy(viewport);
  }
}
