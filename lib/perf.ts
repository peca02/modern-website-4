import { loadPhases, subscribeLoad } from "@/lib/loadClock";

/**
 * Temporary (phase 10, step 2): measures the first load by part. `?perf=run` goes through perfSteps by itself, one page
 * load each, and then lists every result (components/PerfReadout.tsx). Client only.
 *
 * The browser keeps linked programs by their source and the graphics driver keeps its own by their bytecode, so a cold
 * step gives every fragment shader a constant of its own that changes nothing drawn.
 */
export type PerfStep = {
  name: string;
  /** cold: shaders nobody has compiled; warm: those of the cold step before it; site: as every visitor gets them. */
  shaders: "cold" | "warm" | "site";
  /** Afterwards links every program again, one at a time, then all at once behind the running scene. */
  alone: boolean;
};

export const perfSteps: readonly PerfStep[] = [
  { name: "cold 1", shaders: "cold", alone: false },
  { name: "warm 1", shaders: "warm", alone: false },
  { name: "cold 2", shaders: "cold", alone: false },
  { name: "warm 2", shaders: "warm", alone: false },
  { name: "site", shaders: "site", alone: true },
];

type LinkedProgram = {
  name: string;
  vertex: string;
  fragment: string;
  /** Milliseconds since the navigation; ready stays NaN until the program is linked. */
  asked: number;
  ready: number;
  /** Milliseconds the page stood still asking for its state. */
  blocked: number;
};

const saltKey = "holdfast-perf-salt";
const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);

export const perf = {
  on: params.get("perf") === "run",
  step: Number.parseInt(params.get("step") ?? "0", 10) || 0,
  marks: [] as [name: string, at: number][],
  programs: [] as LinkedProgram[],
  gpu: "",
  parallel: false,
  /** Milliseconds the page stood still inside WebGL calls that build programs. */
  building: 0,
  /** Rests the scene's frame loop, or lets it run again. */
  rest: null as ((rests: boolean) => void) | null,
  longTasks: [] as [at: number, length: number][],
  hidden: false,
};

export function mark(name: string): void {
  if (perf.on) perf.marks.push([name, performance.now()]);
}

function newSalt(): number {
  return 100000 + Math.floor(Math.random() * 8000000);
}

function stepSalt(): number | null {
  const shaders = perfSteps[perf.step]?.shaders;
  if (shaders === "cold") {
    const salt = newSalt();
    window.sessionStorage.setItem(saltKey, String(salt));
    return salt;
  }
  return shaders === "warm" ? Number(window.sessionStorage.getItem(saltKey)) : null;
}

/** Nothing is drawn left of the canvas, so the comparison never holds, but no compiler can know that. */
function salted(source: string, salt: number | null): string {
  if (salt === null) return source;
  const main = /void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/;
  const fragment = !source.includes("gl_Position");
  return `${fragment ? source.replace(main, (start) => `${start}\nif (gl_FragCoord.x < -${salt}.0) discard;\n`) : source}\n// ${salt}\n`;
}

const nameOf = (source: string) => /#define SHADER_NAME (.*)/.exec(source)?.[1] ?? /#define SHADER_TYPE (.*)/.exec(source)?.[1] ?? "?";

/** Watches the programs the context builds, from its creation on (scene/Scene.tsx). */
export function watchContext(context: WebGLRenderingContext | WebGL2RenderingContext): void {
  if (!perf.on) return;
  const parallel = context.getExtension("KHR_parallel_shader_compile");
  const names = context.getExtension("WEBGL_debug_renderer_info");
  perf.parallel = parallel !== null;
  perf.gpu = String(context.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : context.RENDERER));
  const salt = stepSalt();
  const sources = new WeakMap<WebGLShader, string>();
  const attached = new WeakMap<WebGLProgram, { vertex: string; fragment: string }>();
  const linked = new WeakMap<WebGLProgram, LinkedProgram>();

  const shaderSource = context.shaderSource.bind(context);
  const compileShader = context.compileShader.bind(context);
  const attachShader = context.attachShader.bind(context);
  const linkProgram = context.linkProgram.bind(context);
  const getProgramParameter = context.getProgramParameter.bind(context);
  const getProgramInfoLog = context.getProgramInfoLog.bind(context);

  const timed = <T>(program: WebGLProgram | null, call: () => T): T => {
    const start = performance.now();
    const result = call();
    const took = performance.now() - start;
    perf.building += took;
    const entry = program ? linked.get(program) : undefined;
    if (entry) entry.blocked += took;
    return result;
  };

  context.shaderSource = (shader, source) => {
    sources.set(shader, source);
    shaderSource(shader, salted(source, salt));
  };
  context.compileShader = (shader) => timed(null, () => compileShader(shader));
  context.attachShader = (program, shader) => {
    const pair = attached.get(program) ?? { vertex: "", fragment: "" };
    const source = sources.get(shader) ?? "";
    if (source.includes("gl_Position")) pair.vertex = source;
    else pair.fragment = source;
    attached.set(program, pair);
    attachShader(program, shader);
  };
  context.linkProgram = (program) => {
    const { vertex, fragment } = attached.get(program) ?? { vertex: "", fragment: "" };
    const entry: LinkedProgram = { name: nameOf(vertex), vertex, fragment, asked: performance.now(), ready: Number.NaN, blocked: 0 };
    linked.set(program, entry);
    perf.programs.push(entry);
    timed(program, () => linkProgram(program));
    if (!parallel) return;
    const poll = () => {
      if (!Number.isNaN(entry.ready)) return;
      if (getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) === true) entry.ready = performance.now();
      else window.setTimeout(poll, 4);
    };
    window.setTimeout(poll, 0);
  };
  const settled = (program: WebGLProgram) => {
    const entry = linked.get(program);
    if (entry && Number.isNaN(entry.ready)) entry.ready = performance.now();
  };
  context.getProgramInfoLog = (program) => {
    const log = timed(program, () => getProgramInfoLog(program));
    settled(program);
    return log;
  };
  context.getProgramParameter = (program: WebGLProgram, name: GLenum) => timed(program, () => getProgramParameter(program, name));
}

/** The moment the GPU has finished everything asked of it so far. */
export function markFinished(context: WebGL2RenderingContext, name: string): void {
  const fence = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  context.flush();
  const poll = () => {
    if (context.getSyncParameter(fence, context.SYNC_STATUS) !== context.SIGNALED) {
      window.setTimeout(poll, 2);
      return;
    }
    context.deleteSync(fence);
    mark(name);
  };
  window.setTimeout(poll, 0);
}

export type AloneResult = { name: string; link: number; use: number; failed: boolean };

const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function bareContext(): { context: WebGL2RenderingContext; status: GLenum } | null {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 4;
  const context = canvas.getContext("webgl2");
  const parallel = context?.getExtension("KHR_parallel_shader_compile");
  if (!context || !parallel) return null;
  for (const name of context.getSupportedExtensions() ?? []) context.getExtension(name);
  return { context, status: parallel.COMPLETION_STATUS_KHR };
}

function startLink(context: WebGL2RenderingContext, source: LinkedProgram, salt: number): WebGLProgram {
  const program = context.createProgram();
  for (const [type, text] of [
    [context.VERTEX_SHADER, source.vertex],
    [context.FRAGMENT_SHADER, source.fragment],
  ] as const) {
    const shader = context.createShader(type);
    if (!shader) continue;
    context.shaderSource(shader, salted(text, salt));
    context.compileShader(shader);
    context.attachShader(program, shader);
  }
  context.linkProgram(program);
  return program;
}

/** Draws one point with the program and waits for it: what its first frame costs beyond the link. */
function firstUse(context: WebGL2RenderingContext, program: WebGLProgram): number {
  const start = performance.now();
  context.useProgram(program);
  const count: number = context.getProgramParameter(program, context.ACTIVE_UNIFORMS);
  const samplers: readonly number[] = [
    context.SAMPLER_2D,
    context.SAMPLER_3D,
    context.SAMPLER_CUBE,
    context.SAMPLER_2D_SHADOW,
    context.SAMPLER_2D_ARRAY,
    context.INT_SAMPLER_2D,
    context.UNSIGNED_INT_SAMPLER_2D,
  ];
  let unit = 0;
  for (let i = 0; i < count; i += 1) {
    const uniform = context.getActiveUniform(program, i);
    if (uniform && samplers.includes(uniform.type)) context.uniform1i(context.getUniformLocation(program, uniform.name), unit++);
  }
  context.drawArrays(context.TRIANGLES, 0, 3);
  context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, new Uint8Array(4));
  return performance.now() - start;
}

/** Every program of the scene linked anew by itself, the scene resting: its own cost, without the others beside it. */
export async function linkAlone(progress: (text: string) => void): Promise<AloneResult[]> {
  const bare = bareContext();
  if (!bare) return [];
  const { context, status } = bare;
  const salt = newSalt();
  const results: AloneResult[] = [];
  for (const [index, source] of perf.programs.entries()) {
    progress(`program ${index + 1} of ${perf.programs.length}`);
    await pause(30);
    const start = performance.now();
    const program = startLink(context, source, salt);
    while (context.getProgramParameter(program, status) !== true) await pause(1);
    const link = performance.now() - start;
    const failed = context.getProgramParameter(program, context.LINK_STATUS) !== true;
    results.push({ name: source.name, link, use: failed ? Number.NaN : firstUse(context, program), failed });
  }
  context.getExtension("WEBGL_lose_context")?.loseContext();
  return results;
}

export type BehindResult = { seconds: number; frames: number; longest: number; over50: number; asking: number };

/** Every program linked at once behind the running scene: whether compiling later would be seen. */
export async function linkBehind(): Promise<BehindResult | null> {
  const bare = bareContext();
  if (!bare) return null;
  const { context, status } = bare;
  const salt = newSalt();
  const gaps: number[] = [];
  let last = performance.now();
  let watching = true;
  const watch = (now: number) => {
    gaps.push(now - last);
    last = now;
    if (watching) window.requestAnimationFrame(watch);
  };
  window.requestAnimationFrame(watch);
  await pause(500);
  gaps.length = 0;
  const start = performance.now();
  const programs = perf.programs.map((source) => startLink(context, source, salt));
  const asking = performance.now() - start;
  let waiting = programs;
  while (waiting.length > 0) {
    await pause(4);
    waiting = waiting.filter((program) => context.getProgramParameter(program, status) !== true);
  }
  const seconds = (performance.now() - start) / 1000;
  await pause(100);
  watching = false;
  context.getExtension("WEBGL_lose_context")?.loseContext();
  return { seconds, frames: gaps.length, longest: Math.max(...gaps), over50: gaps.filter((gap) => gap > 50).length, asking };
}

if (perf.on) {
  mark("page script");
  const seen = new Set<string>();
  subscribeLoad(({ done }) => {
    for (const phase of loadPhases) {
      if (!done.has(phase) || seen.has(phase)) continue;
      seen.add(phase);
      mark(`phase ${phase}`);
    }
  });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) perf.longTasks.push([entry.startTime, entry.duration]);
  }).observe({ type: "longtask", buffered: true });
  perf.hidden = document.hidden;
  document.addEventListener("visibilitychange", () => {
    perf.hidden ||= document.hidden;
  });
}
