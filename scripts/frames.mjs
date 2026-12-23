// The scene's frames at given widths and story positions, drawn deterministically: one drawn frame per shot.
//
//   node scripts/frames.mjs --name new --widths 1440,375 --at 0.8,8.68@86 [--tier high] [--against old]
//                           [--root <checkout>] [--live] [--page] [--port 3110] [--reuse]
//
// In the cloud the scene renders on the CPU, where a frame takes seconds, and shots.mjs draws dozens per shot while the
// scroll and the fades settle. This script takes over the page's clock before it loads (requestAnimationFrame,
// performance.now, Date.now): frames run only when it asks for them, by a set number of milliseconds, and the draw calls
// do nothing except in the frame it keeps. The page's JavaScript runs in full, so the state is the visitor's. The
// shadow map, which is drawn only when what it shows changes (scene/sunShadow.ts), is never skipped; anything new that is
// drawn now and then, or that feeds on earlier frames, needs the same exception (`kept` below).
// It reads the canvas alone, or with --page the whole page as the browser shows it, text, labels and controls included:
// for choosing between looks and for how the text stands over the scene (with --live, as a visitor sees it). Pixel
// comparisons stay with the canvas; the horizon probe and the final checks stay with shots.mjs, which leaves the clock
// alone. CSS transitions run on real time, not on this clock.
//
// A position is a story position, optionally with the crank's winding (8.68@86). The page runs with reduced motion and a
// frozen clock; with --live it runs with full motion and its clock, and a winding to 100 may name milliseconds after it,
// each a shot of the climax (8.68@100+200+560). A position at Landfall's rail may name the light the visitor answers, 1
// to 3 from the left, and with --live milliseconds after it (9.6#3+3000+6000). There a frame depends on the time before
// it, so compare equal lists.
// --root shoots another checkout's build. --against compares with the frames of that name and reports how many pixels
// differ (by more than 10/255 too) and the largest connected group of those; it exits with 1 where a frame is missing.
// Files go to shots/<name>-<width>-<position>.png.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { decodePng } from "./lib/png.mjs";
import { ensureServer, root, scrollAtStory, stopServer } from "./lib/server.mjs";

const heights = { 375: 812, 768: 1024, 1024: 768, 1440: 900, 1920: 1080 };
/** Milliseconds per frame while the page settles, and the frames that takes (ScrollSmoother lags about 1.2 s). */
const settle = { step: 100, still: 20, live: 80 };
/** Milliseconds per frame through the climax and after an answer. */
const flashStep = 40;

function parseArgs(argv) {
  const args = { name: "frame", widths: "1440,375", at: "0", tier: "high", port: "3110", root, against: null, live: false, page: false, reuse: false };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i].replace(/^--/, "");
    if (!(key in args)) throw new Error(`unknown option ${argv[i]}`);
    args[key] = key === "live" || key === "page" || key === "reuse" ? true : argv[++i];
  }
  const positions = args.at.split(",").map((entry) => {
    const [, story, wound, answer, after] = /^([\d.]+)(?:@(\d+)|#([1-3]))?((?:\+\d+)*)$/.exec(entry) ?? [];
    if (story === undefined) throw new Error(`not a position: ${entry}`);
    const moments = after ? after.slice(1).split("+").map(Number) : [];
    if (moments.length > 0 && !(args.live && (wound === "100" || answer))) throw new Error(`${entry}: moments need --live and a winding to 100 or an answer`);
    const name = wound !== undefined ? `${story}@${wound}` : answer !== undefined ? `${story}-answer${answer}` : story;
    return { name, story: Number(story), wound: wound === undefined ? null : Number(wound), answer: answer === undefined ? null : Number(answer), moments };
  });
  const viewports = args.widths.split(",").map((entry) => {
    const [width, height] = entry.split("x").map(Number);
    return { width, height: height || heights[width] || Math.round(width * 0.625) };
  });
  return { ...args, port: Number(args.port), root: resolve(args.root), positions, viewports };
}

/** Runs in the page before its own scripts. */
function takeOver() {
  const nativeFrame = window.requestAnimationFrame.bind(window);
  const date = 1_700_000_000_000;
  let now = 1000;
  let waiting = new Map();
  let id = 0;
  window.requestAnimationFrame = (callback) => {
    id += 1;
    waiting.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (key) => waiting.delete(key);
  performance.now = () => now;
  Date.now = () => date + now;

  const control = {
    skip: false,
    links: 0,
    // The browser delivers scroll events and new sizes in its own frames.
    native: () => new Promise((done) => nativeFrame(() => done())),
    frame(ms) {
      now += ms;
      const running = waiting;
      waiting = new Map();
      for (const [key, callback] of running) if (running.has(key)) callback(now);
    },
    async run(ms, count) {
      for (let i = 0; i < count; i += 1) {
        await control.native();
        control.frame(ms);
      }
    },
  };
  window.__frames = control;

  const gl = WebGL2RenderingContext.prototype;
  let viewport = [0, 0];
  const wrap = (name, make) => {
    gl[name] = make(gl[name]);
  };
  wrap("viewport", (original) => function (x, y, width, height) {
    viewport = [width, height];
    return original.call(this, x, y, width, height);
  });
  const kept = () => viewport[0] === viewport[1] && (viewport[0] === 1024 || viewport[0] === 2048);
  for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) {
    wrap(name, (original) => function (...values) {
      if (!control.skip || kept()) original.apply(this, values);
    });
  }
  wrap("linkProgram", (original) => function (program) {
    control.links += 1;
    return original.call(this, program);
  });
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    return getContext.call(this, type, type === "webgl2" ? { ...options, preserveDrawingBuffer: true } : options);
  };
}

/** Differing pixels between two frames: all, those by more than 10/255, and the largest connected group of these. */
function compare(a, b) {
  if (a.width !== b.width || a.height !== b.height) return `${a.width}x${a.height} against ${b.width}x${b.height}`;
  const { width, height } = a;
  const strong = new Uint8Array(width * height);
  let any = 0;
  let most = 0;
  for (let i = 0; i < width * height; i += 1) {
    let d = 0;
    for (let c = 0; c < 3; c += 1) d = Math.max(d, Math.abs(a.pixels[i * a.channels + c] - b.pixels[i * b.channels + c]));
    if (d > 0) any += 1;
    if (d > 10) strong[i] = 1;
    most = Math.max(most, d);
  }
  if (any === 0) return "identical";
  let count = 0;
  let largest = { size: 0, x: 0, y: 0 };
  for (let start = 0; start < strong.length; start += 1) {
    if (!strong[start]) continue;
    strong[start] = 0;
    const queue = [start];
    for (let k = 0; k < queue.length; k += 1) {
      const x = queue[k] % width;
      const y = (queue[k] - x) / width;
      for (let v = Math.max(y - 1, 0); v <= Math.min(y + 1, height - 1); v += 1) {
        for (let u = Math.max(x - 1, 0); u <= Math.min(x + 1, width - 1); u += 1) {
          if (!strong[v * width + u]) continue;
          strong[v * width + u] = 0;
          queue.push(v * width + u);
        }
      }
    }
    count += queue.length;
    if (queue.length > largest.size) largest = { size: queue.length, x: start % width, y: Math.floor(start / width) };
  }
  const group = count > 0 ? `, the largest group ${largest.size} at ${largest.x},${largest.y}` : "";
  return `${any} pixels differ, by at most ${most}; ${count} by more than 10${group}`;
}

const args = parseArgs(process.argv.slice(2));
const out = `${root}shots`;
mkdirSync(out, { recursive: true });
const server = await ensureServer(args.port, args.reuse, args.root);

async function shoot(viewport) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport, reducedMotion: args.live ? "no-preference" : "reduce" });
    page.on("console", (message) => {
      if (message.type() === "error") console.log("console error:", message.text().slice(0, 500));
    });
    page.on("pageerror", (error) => console.log("page error:", error.message));
    await page.addInitScript(takeOver);
    await page.goto(`http://localhost:${args.port}/?tier=${args.tier}${args.live ? "" : "&clock=0"}`);
    const links = await page.evaluate(async () => {
      const { dataset } = document.documentElement;
      while (dataset.scene !== "ready" || !dataset.load?.includes("fonts") || !dataset.storyBounds) {
        if (dataset.scene === "failed") throw new Error("the scene failed");
        await window.__frames.run(0, 1);
      }
      window.__frames.skip = true;
      return window.__frames.links;
    });
    const bounds = (await page.getAttribute("html", "data-story-bounds")).split(",").map(Number);
    const run = (ms, count) => page.evaluate(([m, n]) => window.__frames.run(m, n), [ms, count]);
    const wind = (value) =>
      page.evaluate((to) => {
        const field = document.querySelector("[data-crank-control] input");
        field.value = String(to);
        field.dispatchEvent(new Event("input"));
      }, value);

    const choose = (light) =>
      page.evaluate((index) => document.querySelectorAll("[data-landfall-control] input")[index].click(), light - 1);

    const keep = async (name) => {
      const got = await page.evaluate(async () => {
        const control = window.__frames;
        await control.native();
        control.skip = false;
        control.frame(0);
        control.skip = true;
        return { url: document.querySelector("canvas").toDataURL("image/png"), story: document.documentElement.dataset.story, links: control.links };
      });
      const png = args.page ? await page.screenshot({ timeout: 120_000 }) : Buffer.from(got.url.split(",")[1], "base64");
      const file = `${viewport.width}-${name}.png`;
      writeFileSync(`${out}/${args.name}-${file}`, png);
      let line = `${args.name}-${file}  story ${got.story}, ${got.links - links} programs linked after ready`;
      if (got.links !== links) process.exitCode = 1;
      if (args.against !== null) {
        const other = `${out}/${args.against}-${file}`;
        if (existsSync(other)) line += `; against ${args.against}: ${compare(decodePng(readFileSync(other)), decodePng(png))}`;
        else {
          line += `; against ${args.against}: no such frame`;
          process.exitCode = 1;
        }
      }
      console.log(line);
    };

    for (const { name, story, wound, answer, moments } of args.positions) {
      await page.evaluate((y) => window.scrollTo(0, y), scrollAtStory(bounds, story));
      await run(0, 2);
      await run(settle.step, args.live ? settle.live : settle.still);
      if (wound !== null) {
        if (moments.length > 0) {
          // The lamp burns and the lens turns before the winding is full, as when a visitor winds it.
          await wind(75);
          await run(settle.step, settle.still);
        }
        await wind(wound);
        if (moments.length === 0) await run(settle.step, settle.still);
      }
      if (answer !== null) {
        await choose(answer);
        if (moments.length === 0) await run(settle.step, settle.still);
      }
      if (moments.length === 0) await keep(name);
      let passed = 0;
      for (const moment of moments) {
        const frames = Math.round((moment - passed) / flashStep);
        await run(flashStep, frames);
        passed += frames * flashStep;
        await keep(`${name}+${moment}`);
      }
    }
  } finally {
    await browser.close();
  }
}

try {
  for (const viewport of args.viewports) await shoot(viewport);
} finally {
  stopServer(server);
}
