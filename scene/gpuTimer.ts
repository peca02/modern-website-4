/** EXT_disjoint_timer_query_webgl2, whose constants TypeScript's DOM types lack. */
const timeElapsed = 0x88bf;
const gpuDisjoint = 0x8fbb;

/**
 * The GPU's time per frame for the measurement build (lib/perf.ts; temporary, phase 6b, step 6), where the browser
 * offers timer queries: a frame rate stops at the screen's refresh rate, while this shows how much of a frame is used.
 */
export class GpuTimer {
  readonly name: string;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly pending: WebGLQuery[] = [];
  private running: WebGLQuery | null = null;

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    const timed = gl instanceof WebGL2RenderingContext && gl.getExtension("EXT_disjoint_timer_query_webgl2") !== null;
    this.gl = timed ? gl : null;
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    this.name = String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }

  begin(): void {
    if (!this.gl) return;
    this.running = this.gl.createQuery();
    if (this.running) this.gl.beginQuery(timeElapsed, this.running);
  }

  end(): void {
    if (!this.gl || !this.running) return;
    this.gl.endQuery(timeElapsed);
    this.pending.push(this.running);
    this.running = null;
  }

  /** Appends the milliseconds of the frames the GPU has finished since the last call. */
  collect(into: number[]): void {
    const { gl, pending } = this;
    if (!gl) return;
    const disjoint = gl.getParameter(gpuDisjoint) === true;
    let query = pending[0];
    while (query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE) === true) {
      const nanoseconds: unknown = gl.getQueryParameter(query, gl.QUERY_RESULT);
      if (!disjoint && typeof nanoseconds === "number") into.push(nanoseconds / 1e6);
      gl.deleteQuery(query);
      pending.shift();
      query = pending[0];
    }
  }
}
