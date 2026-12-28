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
import { log } from "@/lib/perf";

/**
 * The scene's programs, all made ready before the page opens (scene/Readiness.tsx): compiled first, then each drawn once out
 * of sight. Seen on the owner's computer: a program that first draws while the driver still has others in the making holds
 * up the browser's one graphics thread, for seconds in which everything on the page stands still.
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

/** How far a piece of the work has come, 0 to 1. */
type Report = (share: number) => void;

/** Milliseconds between two looks at how many programs are ready. */
const lookMs = 100;

/**
 * Reports the share of the programs that are ready until it is stopped. Only a browser that compiles in parallel can be
 * asked without being held up; in others nothing is known before the end.
 */
function watchPrograms(gl: WebGLRenderer, report: Report): () => void {
  const context = gl.getContext();
  const parallel = context.getExtension("KHR_parallel_shader_compile");
  if (!parallel) return () => undefined;
  const pending = new Set((gl.info.programs ?? []).map(({ program }) => program).filter((program) => program instanceof WebGLProgram));
  const all = pending.size;
  const look = () => {
    for (const program of pending) {
      if (context.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) === true) pending.delete(program);
    }
    if (all > 0) report(1 - pending.size / all);
  };
  const timer = window.setInterval(look, lookMs);
  return () => window.clearInterval(timer);
}

/**
 * Compiles every program without blocking the main thread where the browser compiles in parallel, for the surface it will
 * draw to: compileAsync creates the programs at once, so the target only needs to be set while it is called. `shadows`: the
 * tier draws a shadow map, for which every caster's depth material has a program of its own.
 */
export async function compilePrograms(gl: WebGLRenderer, scene: Scene, camera: Camera, shadows: boolean, report: Report): Promise<void> {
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
  const stopWatching = watchPrograms(gl, report);
  await Promise.all(compiling);
  stopWatching();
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

/** Whether the browser makes programs in the background and tells when they are ready. */
export function makesInBackground(gl: WebGLRenderer): boolean {
  return gl.getContext().getExtension("KHR_parallel_shader_compile") !== null;
}

/**
 * Makes one part's program alone and draws it, and gives the seconds that takes over drawing it again: what a program costs
 * the driver of this computer.
 */
export async function priceOfOne(gl: WebGLRenderer, scene: Scene, camera: Camera): Promise<number> {
  const part = sceneParts(scene)[0];
  if (!part) return 0;
  const started = performance.now();
  const target = chainPrograms.buffer ? new WebGLRenderTarget(1, 1, { type: HalfFloatType }) : null;
  gl.setRenderTarget(target);
  const ready = part.objects.map((object) => gl.compileAsync(object, camera, scene));
  gl.setRenderTarget(null);
  await Promise.all(ready);
  target?.dispose();
  await drawOnce(gl, scene, camera, 0, () => undefined, 1);
  const known = performance.now();
  await drawOnce(gl, scene, camera, 0, () => undefined, 1);
  return Math.max(known - started - (performance.now() - known), 0) / 1000;
}

/** The corner of the surface the first draws go to, in pixels: they are never seen. */
const corner = 16;

/**
 * Draws every part of the scene once, out of sight, also those hidden until their chapter, onto the surface and into the
 * shadow map they will draw to: one part at a time, each program's first draw waited for, so the browser's graphics thread is
 * free between them. `first`: only the first so many parts.
 */
export async function drawOnce(gl: WebGLRenderer, scene: Scene, camera: Camera, shadowMapSize: number, report: Report, first = Infinity): Promise<void> {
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
    for (const [index, part] of parts.slice(0, first).entries()) {
      for (const object of part.objects) object.layers.enable(0);
      if (shadowMapSize > 0) {
        scene.traverse((object) => {
          if (!(object instanceof DirectionalLight) || !object.castShadow) return;
          object.shadow.mapSize.set(shadowMapSize, shadowMapSize);
          object.shadow.needsUpdate = true;
        });
      }
      const started = performance.now();
      gl.setRenderTarget(buffer);
      gl.render(scene, camera);
      gl.setRenderTarget(null);
      for (const object of part.objects) object.layers.disableAll();
      const program = programOf(gl, part);
      if (drawn.has(program)) continue;
      drawn.add(program);
      await finished(gl);
      const took = performance.now() - started;
      if (took > 100) log(`first draw ${index}: ${Math.round(took)} ms`);
      report((index + 1) / parts.length);
    }
    await finished(gl);
  } finally {
    for (const undo of restore) undo();
    if (buffer && viewport) buffer.viewport.copy(viewport);
  }
}
