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
import { keepWaiting } from "@/lib/loadClock";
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
  const readyAt: string[] = [];
  const look = () => {
    for (const program of pending) {
      if (context.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) === true) {
        pending.delete(program);
        readyAt.push((performance.now() / 1000).toFixed(1));
        if (pending.size === 0) log(`${all} programs ready at ${readyAt.join(" ")}`);
      }
    }
    if (all > 0) report(1 - pending.size / all);
  };
  const timer = window.setInterval(look, lookMs);
  return () => {
    window.clearInterval(timer);
    look();
  };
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
  const surface = chainPrograms.buffer ? "target" : "screen";
  compiling.push(compile(scene, scene, surface));
  if (shadows) compiling.push(compile(castersOf(sceneParts(scene)), scene, "target"));
  const stopWatching = watchPrograms(gl, report);
  await Promise.all(compiling);
  stopWatching();
  target.dispose();
}

/** Temporary (lib/perf.ts): makes and draws every program alone, one after another, and logs what each costs. */
export async function priceOf(gl: WebGLRenderer, scene: Scene, camera: Camera, shadowMapSize: number): Promise<void> {
  const parts = sceneParts(scene);
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const surface = chainPrograms.buffer ? target : null;
  const objects = parts.flatMap((part) => part.objects);
  const masks = objects.map((object) => object.layers.mask);
  const shown = objects.map((object) => [object.visible, object.frustumCulled] as const);
  const make = async (what: readonly Object3D[], onto: WebGLRenderTarget | null, lights: Scene | null): Promise<string | null> => {
    const known = new Set(gl.info.programs ?? []);
    const from = performance.now();
    gl.setRenderTarget(onto);
    const ready = what.map((object) => gl.compileAsync(object, camera, lights));
    gl.setRenderTarget(null);
    await Promise.all(ready);
    const made = (gl.info.programs ?? []).filter((program) => !known.has(program));
    return made.length > 0 ? `${made.map(({ id }) => id).join(",")} ready ${Math.round(performance.now() - from)}` : null;
  };
  for (const object of objects) {
    object.layers.disableAll();
    object.visible = true;
    object.frustumCulled = false;
  }
  for (const [index, part] of parts.entries()) {
    keepWaiting();
    const frame = await make(part.objects, surface, scene);
    const casters = shadowMapSize > 0 ? castersOf([part]).children : [];
    const depth = casters.length > 0 ? await make(casters, target, scene) : null;
    if (!frame && !depth) continue;
    for (const object of part.objects) object.layers.enable(0);
    const from = performance.now();
    gl.setRenderTarget(chainPrograms.buffer);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    await finished(gl);
    for (const object of part.objects) object.layers.disableAll();
    log(`part ${index}: ${[frame, depth].filter((entry) => entry !== null).join("; depth ")}; draw ${Math.round(performance.now() - from)}`);
  }
  objects.forEach((object, i) => {
    object.layers.mask = masks[i] ?? 1;
    const [visible, culled] = shown[i] ?? [true, true];
    object.visible = visible;
    object.frustumCulled = culled;
  });
  target.dispose();
  log("priced");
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

/** A program with the light inside the shaft, which takes the longest to make. */
function isHeavy({ material }: Part): boolean {
  return !Array.isArray(material) && "uniforms" in material && typeof material.uniforms === "object" && material.uniforms !== null && "uShaftRayGroups" in material.uniforms;
}

/** The corner of the surface the first draws go to, in pixels: they are never seen. */
const corner = 16;

/**
 * Draws every part of the scene once, out of sight, also those hidden until their chapter, onto the surface and into the
 * shadow map they will draw to: one part at a time, each program's first draw waited for, so the browser's graphics thread is
 * free between them.
 */
export async function drawOnce(gl: WebGLRenderer, scene: Scene, camera: Camera, shadowMapSize: number, report: Report): Promise<void> {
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
  log(`${parts.filter(isHeavy).length} heavy parts of ${parts.length}`);
  const drawn = new Set<unknown>();
  try {
    for (const object of objects) object.layers.disableAll();
    buffer?.viewport.set(0, 0, corner, corner);
    for (const [index, part] of parts.entries()) {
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
      const asked = performance.now() - started;
      gl.setRenderTarget(null);
      for (const object of part.objects) object.layers.disableAll();
      const program = programOf(gl, part);
      if (drawn.has(program)) continue;
      drawn.add(program);
      await finished(gl);
      const took = performance.now() - started;
      if (took > 40) log(`first draw ${index} ${isHeavy(part) ? "heavy" : "light"}: ${Math.round(took)} ms, ${Math.round(asked)} of them asking`);
      report((index + 1) / parts.length);
    }
    await finished(gl);
  } finally {
    for (const undo of restore) undo();
    if (buffer && viewport) buffer.viewport.copy(viewport);
  }
}
