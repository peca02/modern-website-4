/**
 * Temporary (phase 10, step 2b; on the trial link only). `?perf=fresh` opens the site with shaders neither the browser nor
 * the driver knows, as a first visitor's computer does, and tells how long it took. Client only.
 */
const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);

export const perf = { fresh: params.get("perf") === "fresh" };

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
