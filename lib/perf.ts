import type { Material } from "three";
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
  /** Afterwards measures the frame rate at perfPlaces. */
  frames: boolean;
};

export const perfSteps: readonly PerfStep[] = [
  { name: "cold 1", shaders: "cold", frames: false },
  { name: "warm 1", shaders: "warm", frames: false },
  { name: "cold 2", shaders: "cold", frames: false },
  { name: "warm 2", shaders: "warm", frames: false },
  { name: "site", shaders: "site", frames: true },
];

/** Where the frame rate is measured (story positions): the light inside the shaft costs most in the first four. */
export const perfPlaces = [
  { name: "Courses", story: 2.62 },
  { name: "The shaft", story: 3.4 },
  { name: "Rooms", story: 4.45 },
  { name: "The climb", story: 6.3 },
  { name: "The climb, up", story: 6.68 },
  { name: "First light", story: 8.2 },
  { name: "The storm", story: 10.4 },
] as const;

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
  /** `?perf=fresh`: the site as it is, measuring nothing, with shaders neither the browser nor the driver knows. */
  fresh: params.get("perf") === "fresh",
  step: Number.parseInt(params.get("step") ?? "0", 10) || 0,
  marks: [] as [name: string, at: number][],
  programs: [] as LinkedProgram[],
  gpu: "",
  parallel: false,
  /** Milliseconds the page stood still inside WebGL calls that build programs. */
  building: 0,
  /** The first draw of each of the scene's parts, in milliseconds (scene/programs.ts drawOnce). */
  draws: [] as [name: string, ms: number][],
  /** While set, scene/Post.tsx times the GPU's work, milliseconds a frame. */
  timing: false,
  gpuMs: [] as number[],
  longTasks: [] as [at: number, length: number][],
  hidden: false,
};

export function mark(name: string): void {
  if (perf.on) perf.marks.push([name, performance.now()]);
}

export function markDraw(material: Material | Material[], ms: number): void {
  if (perf.on) perf.draws.push([Array.isArray(material) ? "several" : material.type, ms]);
}

function newSalt(): number {
  return 100000 + Math.floor(Math.random() * 8000000);
}

function stepSalt(): number | null {
  if (perf.fresh) return newSalt();
  const shaders = perfSteps[perf.step]?.shaders;
  if (shaders === "cold") {
    const salt = newSalt();
    window.sessionStorage.setItem(saltKey, String(salt));
    return salt;
  }
  return shaders === "warm" ? Number(window.sessionStorage.getItem(saltKey)) : null;
}

/** No comparison ever holds, but no compiler can know that, so neither the browser nor the driver knows the program. */
function salted(source: string, salt: number | null): string {
  if (salt === null) return source;
  const main = /void\s+main\s*\(\s*(?:void)?\s*\)/;
  const body = source.includes("gl_Position")
    ? `perfMain(); if (gl_Position.w < -${salt}.0) gl_Position.x += 1.0;`
    : `if (gl_FragCoord.x < -${salt}.0) discard; perfMain();`;
  return `${source.replace(main, "void perfMain()")}\nvoid main() { ${body} }\n`;
}

const nameOf = (source: string) => /#define SHADER_NAME (.*)/.exec(source)?.[1] ?? /#define SHADER_TYPE (.*)/.exec(source)?.[1] ?? "?";

/** Watches the programs the context builds, from its creation on (scene/Scene.tsx). */
export function watchContext(context: WebGLRenderingContext | WebGL2RenderingContext): void {
  if (perf.fresh) {
    const salt = stepSalt();
    const shaderSource = context.shaderSource.bind(context);
    context.shaderSource = (shader, source) => shaderSource(shader, salted(source, salt));
  }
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
