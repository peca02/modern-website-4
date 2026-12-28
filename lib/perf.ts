/**
 * Temporary (phase 10, step 3; on the trial link only). `?perf=fresh` opens the site with shaders neither the browser nor
 * the driver knows, as a first visitor's computer does, and tells how long it took. Client only.
 */
const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);

/**
 * `?perf=test` loads the site several times by itself, each time as a first visit, and keeps one log of all. cost: every
 * program is made alone, waited for and drawn at once, so its whole price shows, the driver's part included. Before:
 * lines: as the site does it; rest: the first draws wait until restUntil seconds after the programs were asked for, about
 * what this computer takes for all of them when none is reported ready before it is.
 */
export const modes = ["cost", "cost", "cost"] as const;
export const restUntil = 22;
const testing = params.get("perf") === "test";
const visit = Math.min(Math.max(Number(params.get("visit") ?? 0) || 0, 0), modes.length - 1);

export const perf = { fresh: testing || params.get("perf") === "fresh", testing, visit, mode: testing ? "cost" : "lines" };

const logKey = "holdfast-perf";

/** Keeps this visit's log and goes on to the next one; true when there is none left. */
export function nextVisit(): boolean {
  if (!perf.testing) return true;
  const kept = perf.visit === 0 ? "" : (window.sessionStorage.getItem(logKey) ?? "");
  const all = `${kept}== visit ${perf.visit + 1}: ${perf.mode}\n${lines.join("\n")}\n`;
  window.sessionStorage.setItem(logKey, all);
  if (perf.visit === modes.length - 1) return true;
  const url = new URL(window.location.href);
  url.searchParams.set("visit", String(perf.visit + 1));
  window.location.replace(url);
  return false;
}

export function wholeLog(): string {
  return perf.testing ? (window.sessionStorage.getItem(logKey) ?? "") : lines.join("\n");
}

export const lines: string[] = [];

export function log(line: string): void {
  if (perf.fresh) lines.push(`${(performance.now() / 1000).toFixed(2).padStart(7)}  ${line}`);
}

/** No comparison ever holds, but no compiler can know that, so neither the browser nor the driver knows the program. */
function salted(source: string, salt: number): string {
  const main = /void\s+main\s*\(\s*(?:void)?\s*\)/;
  const body = source.includes("gl_Position")
    ? `perfMain(); if (gl_Position.w < -${salt}.0) gl_Position.x += 1.0;`
    : `if (gl_FragCoord.x < -${salt}.0) discard; perfMain();`;
  return `${source.replace(main, "void perfMain()")}\nvoid main() { ${body} }\n`;
}

/** Watches the context from its creation on (scene/Scene.tsx). */
export function watchContext(context: WebGLRenderingContext | WebGL2RenderingContext): void {
  if (!perf.fresh) return;
  const salt = 100000 + Math.floor(Math.random() * 8000000);
  const shaderSource = context.shaderSource.bind(context);
  context.shaderSource = (shader, source) => shaderSource(shader, salted(source, salt));
  const names = context.getExtension("WEBGL_debug_renderer_info");
  log(String(context.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : context.RENDERER)));
  log(`compiles in parallel: ${context.getExtension("KHR_parallel_shader_compile") ? "yes" : "no"}`);
}
