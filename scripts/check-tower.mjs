// Compares the stones' JavaScript placement and arrival with the GLSL generated from the same model
// (lib/lighthouse/tower.ts: stoneWorld and towerGlsl).
//
//   node scripts/check-tower.mjs
//
// Places template points of stones from every course and kind (the closing stone and every stone cut to an opening
// included) at heights across their course and at progress through their arrival, the closing stone also lowered by
// the control, once in JavaScript
// (double precision) and once in headless Chromium: the generated GLSL renders each sample into an RGBA32F target
// (WebGL 2 with EXT_color_buffer_float), read back with readPixels as floats. Fails when a position differs by more
// than 1 mm or the share that shows by more than 1e-3, or when a value is not finite. Run it after any change to the stones, their arrival or their GLSL.
import { chromium } from "playwright";
import { closingStone, ringMiddle, ringStoneOutline, stoneWorld, stones, templateEnds, towerGlsl } from "../lib/lighthouse/tower.ts";
import { difference } from "./lib/difference.mjs";

const positionTolerance = 0.001;
const shownTolerance = 0.001;

const kindIndex = { centre: 0, ring: 1, facing: 2 };
const centrePoints = [
  { u: 1, da: 0, v: 0, dr: 0 },
  ...Array.from({ length: 6 }, (_, k) => ({ u: Math.cos(k * 1.047), da: Math.sin(k * 1.047), v: 1, dr: 0 })),
];
const outlineOf = (stone) => ringStoneOutline(6, stone.kind === "facing", templateEnds(stone));
const progress = [0, 0.1, 0.3, 0.42, 0.55, 0.7, 0.9, 0.95, 1];
const heights = [0, 0.5, 1];

// Every fifth stone, the closing stone and every stone cut to an opening.
const isCut = (stone) => stone.cut.some((value) => value !== 0);
const chosen = stones.filter((stone, i) => i % 5 === 0 || stone.id === closingStone.id || isCut(stone));
const samples = [];
for (const stone of chosen) {
  const points = stone.kind === "centre" ? centrePoints : outlineOf(stone);
  const lowerings = stone.id === closingStone.id ? [0, 0.5, 0.99, 1] : [0];
  points.forEach((point, p) => {
    for (const w of heights) {
      for (const t of progress) {
        // A spread of the combinations keeps the run small: each point takes every height, every third progress.
        if ((p + progress.indexOf(t)) % 3 !== 0 && stone.id !== closingStone.id) continue;
        for (const lowered of lowerings) samples.push({ stone, point, w, t, lowered });
      }
    }
  });
}

const fields = samples.map(({ stone, point, w, t, lowered }) => {
  const middle = stone.kind === "centre" ? stone.outer : ringMiddle(stone);
  return [
    [Math.cos(stone.start), Math.sin(stone.start), stone.span, stone.inner],
    [middle, stone.bottom, stone.height, stone.tenon],
    [point.u, point.da, point.v, point.dr],
    [kindIndex[stone.kind], stone.id === closingStone.id ? 1 : 0, w, t],
    [lowered, 0, 0, 0],
    [...stone.cut],
  ];
});

const vertex = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
precision highp int;
${towerGlsl}
uniform highp sampler2D uData;
out vec4 result;
void main() {
  int x = int(gl_FragCoord.x);
  int y = int(gl_FragCoord.y) * 6;
  vec4 stone0 = texelFetch(uData, ivec2(x, y), 0);
  vec4 stone1 = texelFetch(uData, ivec2(x, y + 1), 0);
  vec4 point = texelFetch(uData, ivec2(x, y + 2), 0);
  vec4 info = texelFetch(uData, ivec2(x, y + 3), 0);
  vec4 extra = texelFetch(uData, ivec2(x, y + 4), 0);
  vec4 cut = texelFetch(uData, ivec2(x, y + 5), 0);
  result = stoneWorld(stone0, stone1, cut, info.x, info.y, point, info.z, info.w, extra.x);
}`;

const browser = await chromium.launch();
let pixels;
try {
  const page = await browser.newPage();
  await page.setContent("<canvas></canvas>");
  pixels = await page.evaluate(
    ({ vertex, fragment, fields }) => {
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

      // Samples in rows of 256; each takes six texels of input, one above another.
      const width = 256;
      const height = Math.ceil(fields.length / width);
      const data = new Float32Array(width * height * 6 * 4);
      fields.forEach((rows, i) => {
        const x = i % width;
        const y = Math.floor(i / width) * 6;
        rows.forEach((values, row) => data.set(values, ((y + row) * width + x) * 4));
      });
      const input = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, input);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height * 6, 0, gl.RGBA, gl.FLOAT, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.uniform1i(gl.getUniformLocation(program, "uData"), 0);

      const target = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, target);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height);
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("RGBA32F target is not renderable");
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, input);
      gl.bindVertexArray(gl.createVertexArray());
      gl.viewport(0, 0, width, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const out = new Float32Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, out);
      return Array.from(out);
    },
    { vertex, fragment, fields },
  );
} finally {
  await browser.close();
}

const world = { x: 0, y: 0, z: 0 };
let worstPosition = { delta: 0 };
let worstShown = { delta: 0 };
samples.forEach(({ stone, point, w, t, lowered }, i) => {
  const shown = stoneWorld(stone, point, w, t, lowered, world);
  const positionDelta = difference([world.x, world.y, world.z], pixels.slice(i * 4, i * 4 + 3));
  if (positionDelta > worstPosition.delta) worstPosition = { delta: positionDelta, stone, w, t, lowered };
  const shownDelta = difference([shown], [pixels[i * 4 + 3]]);
  if (shownDelta > worstShown.delta) worstShown = { delta: shownDelta, stone, w, t, lowered };
});

const describe = (worst) =>
  worst.stone === undefined ? "" : ` (stone ${worst.stone.id}, ${worst.stone.kind}, course ${worst.stone.course + 1}, w ${worst.w}, t ${worst.t}, lowered ${worst.lowered})`;
console.log(`tower: ${samples.length} samples from ${chosen.length} stones of ${stones.length}`);
console.log(`tower: largest position difference ${(worstPosition.delta * 1000).toFixed(4)} mm${describe(worstPosition)}`);
console.log(`tower: largest shown difference ${worstShown.delta.toExponential(2)}${describe(worstShown)}`);
if (worstPosition.delta > positionTolerance || worstShown.delta > shownTolerance) {
  console.error(`tower: FAIL (positions within ${positionTolerance * 1000} mm and shown within ${shownTolerance} required)`);
  process.exit(1);
}
console.log("tower: JavaScript and GLSL agree");
