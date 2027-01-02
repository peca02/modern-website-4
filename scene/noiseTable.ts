import { DataUtils } from "three";
import { noiseTableData, noiseTableSize } from "@/lib/lighthouse/noise";

const unit = 15;

export function bindNoiseTable(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  if (!(gl instanceof WebGL2RenderingContext)) return;
  const data = Uint16Array.from(noiseTableData(), (value) => DataUtils.toHalfFloat(value));
  const was = Number(gl.getParameter(gl.ACTIVE_TEXTURE));
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const wrap of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(wrap, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, noiseTableSize, noiseTableSize, 0, gl.RGBA, gl.HALF_FLOAT, data);
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
  gl.activeTexture(was);
  const told = new WeakSet<WebGLProgram>();
  const takeProgram = gl.useProgram.bind(gl);
  gl.useProgram = (program) => {
    takeProgram(program);
    if (!program || told.has(program)) return;
    told.add(program);
    const at = gl.getUniformLocation(program, "uNoiseTable");
    if (at) gl.uniform1i(at, unit);
  };
}
