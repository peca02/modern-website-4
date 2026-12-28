// Compares the sea's JavaScript waves with the GLSL generated from the same arrays (lib/lighthouse/sea.ts).
//
//   node scripts/check-waves.mjs
//
// Evaluates the offset of 128 grid points (64 from the reef out to the horizon and 64 within 45 m of the tower, where the
// storm's crests grow) at three times, for each tier's wave count, two sea states and three strengths of the storm (its
// own time running ahead of the clock's), once in JavaScript (double precision) and once in headless Chromium:
// the generated GLSL renders each sample into an RGBA32F target (WebGL 2 with EXT_color_buffer_float), read
// back with readPixels as floats. Fails when an offset differs by more than 1 mm (3 mm in the storm) or a normal component
// by more than 1e-3, or when a value is not finite. Run it after any change to the waves or their GLSL.
import { chromium } from "playwright";
import { tiers } from "../lib/quality.ts";
import { seaGlsl, seaNormal, seaOffset, seaOffsetsAlong, stormPhases, stormWaveCount, waveCount, wavePhases } from "../lib/lighthouse/sea.ts";
import { difference } from "./lib/difference.mjs";

const offsetTolerance = 0.001;
/** The storm's crests stand up to 15 m over still water, and SwiftShader's sine and cosine are up to 1.9e-4 off (measured). */
const alongTolerance = 1e-5;
const stormOffsetTolerance = 0.003;
const normalTolerance = 0.001;

const points = [];
for (let i = 0; i < 64; i += 1) {
  // A fixed spiral: dense near the reef, sparse out to 2.4 km.
  const radius = 2 + 2400 * (i / 63) ** 2.2;
  const angle = i * 2.399963;
  points.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
}
for (let i = 0; i < 64; i += 1) {
  const radius = 45 * Math.sqrt((i + 0.5) / 64);
  const angle = 1 + i * 2.399963;
  points.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
}
const times = [0, 37.31, 611.97];
const counts = [...new Set(Object.values(tiers).map((tier) => tier.waves))];
const amplitudes = [1, 2];
const strengths = [0, 0.5, 1];
/** The storm's time runs this far ahead of the clock's, in seconds, as the scroll carries it on. */
const stormAhead = 8.3;

const rows = [];
for (const time of times) {
  for (const count of counts) {
    for (const amplitude of amplitudes) {
      for (const strength of strengths) {
        const storm = { strength, time: time + stormAhead };
        const phases = Array.from(wavePhases(time, new Float32Array(waveCount)));
        rows.push({ time, count, amplitude, storm, phases, stormPhases: Array.from(stormPhases(storm.time, new Float32Array(stormWaveCount))) });
      }
    }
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
${seaGlsl}
uniform vec2 uPoints[${points.length}];
uniform int uMode;
out vec4 result;
void main() {
  vec2 p = uPoints[int(gl_FragCoord.x)];
  if (uMode == 0) {
    result = vec4(seaOffset(p, 0.0), 0.0);
  } else {
    float jacobian;
    float slopeVariance;
    result = vec4(seaNormal(p, 0.0, jacobian, slopeVariance), 0.0);
  }
}`;

const browser = await chromium.launch();
let gpu;
try {
  const page = await browser.newPage();
  await page.setContent("<canvas></canvas>");
  gpu = await page.evaluate(
    ({ vertex, fragment, points, rows }) => {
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

      const width = points.length;
      const height = rows.length;
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height);
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("RGBA32F target is not renderable");
      gl.bindVertexArray(gl.createVertexArray());

      gl.uniform2fv(gl.getUniformLocation(program, "uPoints"), points.flat());
      const result = [];
      for (const mode of [0, 1]) {
        gl.uniform1i(gl.getUniformLocation(program, "uMode"), mode);
        rows.forEach((row, index) => {
          gl.uniform1fv(gl.getUniformLocation(program, "uSeaPhase"), row.phases);
          gl.uniform1i(gl.getUniformLocation(program, "uSeaWaves"), row.count);
          gl.uniform1f(gl.getUniformLocation(program, "uSeaAmplitude"), row.amplitude);
          gl.uniform1f(gl.getUniformLocation(program, "uStormSea"), row.storm.strength);
          gl.uniform1fv(gl.getUniformLocation(program, "uStormPhase"), row.stormPhases);
          gl.viewport(0, index, width, 1);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        });
        const pixels = new Float32Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, pixels);
        result.push(Array.from(pixels));
      }
      return result;
    },
    { vertex, fragment, points, rows },
  );
} finally {
  await browser.close();
}

const [offsets, normals] = gpu;
const offset = { x: 0, y: 0, z: 0 };
const normal = { x: 0, y: 0, z: 0 };
let worstOffset = { delta: 0 };
let worstStormOffset = { delta: 0 };
let worstNormal = { delta: 0 };
rows.forEach((row, r) => {
  points.forEach(([x, z], p) => {
    const i = (r * points.length + p) * 4;
    seaOffset(x, z, row.time, row.count, row.amplitude, row.storm, offset);
    const offsetDelta = difference([offset.x, offset.y, offset.z], offsets.slice(i, i + 3));
    if (row.storm.strength > 0) {
      if (offsetDelta > worstStormOffset.delta) worstStormOffset = { delta: offsetDelta, x, z, ...row };
    } else if (offsetDelta > worstOffset.delta) worstOffset = { delta: offsetDelta, x, z, ...row };

    seaNormal(x, z, row.time, row.count, row.amplitude, row.storm, normal);
    const normalDelta = difference([normal.x, normal.y, normal.z], normals.slice(i, i + 3));
    if (normalDelta > worstNormal.delta) worstNormal = { delta: normalDelta, x, z, ...row };
  });
});

// The same waves along a straight row, as the preloader draws them (lib/seaLines.ts): 300 points in each of 200 rows.
let worstAlong = 0;
const along = new Float32Array(900);
for (let k = 0; k < 200; k += 1) {
  const line = { x: 11 * k - 1000, z: 900 - 9 * k, stepX: Math.cos(k) * 3, stepZ: Math.sin(k) * 3, points: 300 };
  const time = 2.5 * k;
  const count = 1 + (k % waveCount);
  seaOffsetsAlong(line, time, count, 0.8, along);
  for (let j = 0; j < line.points; j += 1) {
    seaOffset(line.x + j * line.stepX, line.z + j * line.stepZ, time, count, 0.8, { strength: 0, time: 0 }, offset);
    worstAlong = Math.max(worstAlong, difference([offset.x, offset.y, offset.z], along.slice(j * 3, j * 3 + 3)));
  }
}

const describe = (worst) =>
  worst.x === undefined
    ? ""
    : ` at (${worst.x.toFixed(1)}, ${worst.z.toFixed(1)}) m, t ${worst.time} s, ${worst.count} waves, sea state ${worst.amplitude}, storm ${worst.storm.strength}`;
const samples = rows.length * points.length;
console.log(`waves: ${samples} samples (${points.length} points, ${times.length} times, wave counts ${counts.join(", ")}, sea states ${amplitudes.join(", ")}, storm ${strengths.join(", ")})`);
console.log(`waves: largest offset difference ${(worstOffset.delta * 1000).toFixed(4)} mm${describe(worstOffset)}`);
console.log(`waves: largest offset difference in the storm ${(worstStormOffset.delta * 1000).toFixed(4)} mm${describe(worstStormOffset)}`);
console.log(`waves: largest normal difference ${worstNormal.delta.toExponential(2)}${describe(worstNormal)}`);
console.log(`waves: largest difference along a row ${(worstAlong * 1000).toFixed(4)} mm`);
const failed = worstAlong > alongTolerance || worstOffset.delta > offsetTolerance || worstStormOffset.delta > stormOffsetTolerance || worstNormal.delta > normalTolerance;
if (failed) {
  console.error(`waves: FAIL (offsets within ${offsetTolerance * 1000} mm, in the storm ${stormOffsetTolerance * 1000} mm, and normals within ${normalTolerance} required)`);
  process.exit(1);
}
console.log("waves: JavaScript and GLSL agree");
