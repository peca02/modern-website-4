// Screenshots at given widths and story positions, all in one run.
//
//   node scripts/shots.mjs --widths 1440,375 --at 0,2.5,10.9 [--tier low] [--clock 0] [--no-scene]
//                          [--name step] [--out shots] [--port 3100] [--reuse] [--reduced] [--dsf 1]
//
// Starts `next start` on the port (run `npm run build` first) and stops it at the end; a server that
// already answers there is used only with --reuse, since it may serve an old build. For each width it
// loads the page once (with ?tier= and ?clock=), waits for the fonts and the scroll driver
// (data-load~="fonts", data-story-bounds) and, unless --no-scene, for the scene (data-scene="ready");
// then for each story position it scrolls to it, waits until <html data-story> settles at the target
// (ScrollSmoother lags about 1.2 s) and two more frames, and shoots the viewport.
// Widths take an optional height (1440x900); the defaults are 375x812, 768x1024, 1024x768, 1440x900
// and 1920x1080. --reduced emulates prefers-reduced-motion. With the scene ready, each line reports
// whether the top left pixel (the scene's clear colour) equals the page colour.
// Files go to shots/<name>-<width>-<position>.png.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { decodePng } from "./lib/png.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const heights = { 375: 812, 768: 1024, 1024: 768, 1440: 900, 1920: 1080 };

function parseArgs(argv) {
  const args = { widths: "1440,375", at: "0", tier: null, clock: "0", scene: true, reuse: false, reduced: false, name: "shot", out: "shots", port: 3100, dsf: 1 };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i].replace(/^--/, "");
    if (key === "no-scene") args.scene = false;
    else if (key === "reuse") args.reuse = true;
    else if (key === "reduced") args.reduced = true;
    else args[key] = argv[++i];
  }
  return {
    ...args,
    port: Number(args.port),
    dsf: Number(args.dsf),
    viewports: String(args.widths)
      .split(",")
      .map((entry) => {
        const [w, h] = entry.split("x").map(Number);
        return { width: w, height: h || heights[w] || Math.round(w * 0.625) };
      }),
    positions: String(args.at).split(",").map(Number),
  };
}

async function answers(url) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

async function ensureServer(port, reuse) {
  const url = `http://localhost:${port}/`;
  if (await answers(url)) {
    if (reuse) return null;
    throw new Error(`port ${port} is taken: stop that server (it may serve an old build) or pass --reuse`);
  }
  const server = spawn("npx", ["next", "start", "-p", String(port)], { cwd: root, stdio: "ignore", detached: true });
  for (let i = 0; i < 120; i += 1) {
    if (await answers(url)) return server;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`next start did not answer on port ${port}`);
}

// Mirrors scrollAtStory in lib/story.ts.
function scrollAtStory(bounds, position) {
  const count = bounds.length - 1;
  const index = Math.min(Math.max(Math.floor(position), 0), count - 1);
  const start = bounds[index];
  const end = bounds[index + 1];
  return start + (end - start) * Math.min(Math.max(position - index, 0), 1);
}

const args = parseArgs(process.argv.slice(2));
mkdirSync(`${root}${args.out}`, { recursive: true });
const server = await ensureServer(args.port, args.reuse);
const browser = await chromium.launch();
const files = [];

try {
  for (const viewport of args.viewports) {
    const page = await browser.newPage({
      viewport,
      deviceScaleFactor: args.dsf,
      reducedMotion: args.reduced ? "reduce" : "no-preference",
    });
    page.on("pageerror", (error) => console.error(`page error (${viewport.width}): ${error.message}`));
    const query = new URLSearchParams();
    if (args.tier) query.set("tier", args.tier);
    if (args.clock !== null && args.clock !== "none") query.set("clock", args.clock);
    await page.goto(`http://localhost:${args.port}/?${query}`, { waitUntil: "load" });
    await page.waitForSelector('html[data-load~="fonts"][data-story-bounds]', { timeout: 60_000 });
    if (args.scene) await page.waitForSelector('html[data-scene="ready"]', { timeout: 300_000 });

    for (const position of args.positions) {
      const bounds = (await page.getAttribute("html", "data-story-bounds")).split(",").map(Number);
      const y = scrollAtStory(bounds, position);
      await page.evaluate((top) => window.scrollTo(0, top), y);
      const target = bounds.length - 1 <= position ? bounds.length - 1 : position;
      await page.waitForFunction(
        (goal) => {
          const now = Number(document.documentElement.dataset.story);
          const state = (window.__shotSettle ??= { last: NaN, still: 0 });
          state.still = Math.abs(now - state.last) < 1e-4 ? state.still + 1 : 0;
          state.last = now;
          return Math.abs(now - goal) < 0.003 && state.still >= 3;
        },
        target,
        { polling: 100, timeout: 120_000 },
      );
      await page.evaluate(() => {
        window.__shotSettle = undefined;
        return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      const file = `${args.out}/${args.name}-${viewport.width}-${position}.png`;
      await page.screenshot({ path: `${root}${file}` });
      const { story, night, pageColour, scene } = await page.evaluate(() => {
        const html = document.documentElement;
        const probe = document.createElement("div");
        probe.style.color = "var(--color-page)";
        document.body.append(probe);
        const colour = getComputedStyle(probe).color;
        probe.remove();
        return { story: html.dataset.story, night: html.hasAttribute("data-night"), pageColour: colour, scene: html.dataset.scene };
      });
      // The top left corner shows the scene's clear colour; it must equal the page colour.
      const expected = pageColour.match(/\d+/g).slice(0, 3).map(Number);
      const corner = decodePng(readFileSync(`${root}${file}`)).at(2 * args.dsf, 2 * args.dsf);
      const delta = Math.max(...corner.map((c, i) => Math.abs(c - expected[i])));
      const colourNote = scene === "ready" ? `, corner ${delta <= 2 ? "matches" : "differs from"} page colour by ${delta}` : "";
      files.push(`${file} (story ${story}${night ? ", night" : ""}${colourNote})`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  if (server) process.kill(-server.pid);
}

console.log(files.join("\n"));
