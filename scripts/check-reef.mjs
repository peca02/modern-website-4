// Compares the reef's JavaScript height field with the GLSL generated from the same constants (lib/lighthouse/reef.ts).
//
//   node scripts/check-reef.mjs
//
// Evaluates the height and its gradient at 16384 points over the reef and the sea floor around it, as far as the sea
// reads them (80 m from the axis, scene/sea/Sea.tsx), once in JavaScript (double precision) and once in headless Chromium: the generated GLSL renders each sample into an
// RGBA32F target (WebGL 2 with EXT_color_buffer_float), read back with readPixels as floats. Fails when a height
// differs by more than 1 mm or a gradient component by more than 0.01, or when a value is not finite. Run it after any change to the reef or its GLSL.
import { chromium } from "playwright";
import { noiseGlsl } from "../lib/lighthouse/noise.ts";
import { reefGlsl, reefHeight } from "../lib/lighthouse/reef.ts";
import { difference } from "./lib/difference.mjs";

const heightTolerance = 0.001;
// The GPU's sine (about 1e-4 off in SwiftShader) in the terraces leaves gradients a few ten-thousandths off; the margin
// keeps room for other GPUs. A mistake in the formulas shows as centimetres.
const gradientTolerance = 0.01;

const extent = 85;
const columns = 128;
const rows = 128;
const points = [];
for (let j = 0; j < rows; j += 1) {
  for (let i = 0; i < columns; i += 1) {
    // A jittered grid, so samples fall on every part of the profile, the joints and the terraces.
    const jitter = (k) => (Math.sin(k * 12.9898 + 4.1) * 43758.5453) % 1;
    const at = (cell, cells, k) => extent * ((2 * (cell + 0.5 + 0.45 * jitter(k))) / cells - 1);
    points.push([at(i, columns, j * columns + i), at(j, rows, j * columns + i + 7919)]);
  }
}

const vertex = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
precision highp int;
${noiseGlsl}
${reefGlsl}
uniform vec2 uPoints[${columns}];
out vec4 result;
void main() {
  vec2 gradient;
  float height = reefHeight(uPoints[int(gl_FragCoord.x)], gradient);
  result = vec4(height, gradient, 0.0);
}`;

const browser = await chromium.launch();
let pixels;
try {
  const page = await browser.newPage();
  await page.setContent("<canvas></canvas>");
  pixels = await page.evaluate(
    ({ vertex, fragment, points, columns, rows }) => {
      const canvas = document.querySelector("canvas");
      const gl = canvas.getContext("webgl2");
      if (!gl) throw new Error("no WebGL 2");
      if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no EXT_color_buffer_float");
      const compile = (type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        return shader;
      };
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);

      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, columns, rows);
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("RGBA32F target is not renderable");
      gl.bindVertexArray(gl.createVertexArray());

      const location = gl.getUniformLocation(program, "uPoints");
      for (let row = 0; row < rows; row += 1) {
        gl.uniform2fv(location, points.slice(row * columns, (row + 1) * columns).flat());
        gl.viewport(0, row, columns, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      const result = new Float32Array(columns * rows * 4);
      gl.readPixels(0, 0, columns, rows, gl.RGBA, gl.FLOAT, result);
      return Array.from(result);
    },
    { vertex, fragment, points, columns, rows },
  );
} finally {
  await browser.close();
}

const gradient = { x: 0, z: 0 };
let worstHeight = { delta: 0 };
let worstGradient = { delta: 0 };
points.forEach(([x, z], p) => {
  const height = reefHeight(x, z, gradient);
  const heightDelta = difference([height], [pixels[p * 4]]);
  if (heightDelta > worstHeight.delta) worstHeight = { delta: heightDelta, x, z };
  const gradientDelta = difference([gradient.x, gradient.z], pixels.slice(p * 4 + 1, p * 4 + 3));
  if (gradientDelta > worstGradient.delta) worstGradient = { delta: gradientDelta, x, z };
});

const describe = (worst) => (worst.x === undefined ? "" : ` at (${worst.x.toFixed(2)}, ${worst.z.toFixed(2)}) m`);
console.log(`reef: ${points.length} samples over ±${extent} m`);
console.log(`reef: largest height difference ${(worstHeight.delta * 1000).toFixed(4)} mm${describe(worstHeight)}`);
console.log(`reef: largest gradient difference ${worstGradient.delta.toExponential(2)}${describe(worstGradient)}`);
if (worstHeight.delta > heightTolerance || worstGradient.delta > gradientTolerance) {
  console.error(`reef: FAIL (heights within ${heightTolerance * 1000} mm and gradients within ${gradientTolerance} required)`);
  process.exit(1);
}
console.log("reef: JavaScript and GLSL agree");
