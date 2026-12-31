// Where in the story the browser makes a small program of its own for a new way of drawing the page (a text that fades or
// scales, a mask, a stroke): one made while the graphics driver works on the scene's programs can hold up the whole page,
// so the preloader rehearses them all before (lib/rehearsal.ts, components/Rehearsal.tsx).
//
//   node scripts/browser-programs.mjs [--widths 1440,390] [--port 3130] [--reuse]
//
// The container's browser draws the page itself on the processor, without such programs, so this one draws through Mesa on a
// screen of its own: apt-get install -y xvfb libgl1-mesa-dri mesa-vulkan-drivers libegl1 libgles2 libglx-mesa0. Run
// `npm run build` first. The scene's programs are played (scripts/lib/compiler.mjs) and its canvas stays empty. Exits with 1
// when one is made after the scene has asked for its programs.
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { slowCompiler } from "./lib/compiler.mjs";
import { ensureServer, pageScrollAt, stopServer } from "./lib/server.mjs";

const heights = { 375: 812, 390: 800, 768: 1024, 1024: 768, 1440: 900, 1920: 1080 };
const args = { widths: "1440,390", port: "3130", reuse: false };
const given = process.argv.slice(2);
for (let i = 0; i < given.length; i += 1) {
  const key = given[i].replace(/^--/, "");
  if (!(key in args)) throw new Error(`unknown option ${given[i]}`);
  args[key] = key === "reuse" ? true : given[++i];
}

const display = ":78";
/** Story positions apart, and the milliseconds the page stands at each: a change of text takes about a second. */
const walk = { step: 0.17, stand: 430 };

/** Takes the mouse across the page as a visitor does, with a press, over a link and a button of the header and off the page, so the cursor's ring moves, grows, draws in and goes. */
async function wander(page, width, height) {
  await page.mouse.move(width * 0.7, height * 0.8, { steps: 4 });
  await page.mouse.down();
  await page.mouse.move(width * 0.6, height * 0.2, { steps: 4 });
  await page.mouse.up();
  const link = await page.locator("header a").nth(1).boundingBox();
  await page.mouse.move(link.x + link.width / 2, link.y + link.height / 2, { steps: 4 });
  const button = await page.locator("[data-sound]").boundingBox();
  await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2, { steps: 4 });
  await page.mouse.move(width * 0.5, -5, { steps: 3 });
}

async function measure(width) {
  const height = heights[width] ?? Math.round(width * 0.625);
  const browser = await chromium.launch({
    headless: false,
    env: { ...process.env, DISPLAY: display },
    ignoreDefaultArgs: ["--use-angle=swiftshader-webgl", "--enable-unsafe-swiftshader", "--disable-gpu"],
    args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--use-gl=angle", "--use-angle=gl", "--disable-gpu-shader-disk-cache"],
  });
  try {
    const events = [];
    const trace = await browser.newBrowserCDPSession();
    trace.on("Tracing.dataCollected", ({ value }) => events.push(...value.filter(({ name }) => name === "cache_miss" || name.startsWith("AT ") || name.endsWith("DoLinkProgram"))));
    await trace.send("Tracing.start", {
      transferMode: "ReportEvents",
      traceConfig: { recordMode: "recordAsMuchAsPossible", includedCategories: ["blink.user_timing", "gpu", "disabled-by-default-skia.shaders"] },
    });
    const page = await browser.newPage({ viewport: { width, height } });
    page.on("pageerror", (error) => console.log("page error:", error.message));
    await page.addInitScript(slowCompiler, { each: 0.02 });
    const at = (place) => page.evaluate((name) => performance.mark(`AT ${name}`), place);
    await page.goto(`http://localhost:${args.port}/?tier=low`, { waitUntil: "commit" });
    await page.waitForSelector('html[data-preloader="opening"]', { state: "attached", timeout: 60_000 });
    await at("the opening");
    await page.waitForSelector('html[data-preloader="released"]', { state: "attached", timeout: 60_000 });
    const bounds = (await page.getAttribute("html", "data-story-bounds")).split(",").map(Number);
    for (let position = 0.1; position < 12; position += walk.step) {
      await at(position.toFixed(2));
      await page.evaluate((y) => window.scrollTo(0, y), pageScrollAt(bounds, position, height));
      await wander(page, width, height);
      await page.waitForTimeout(walk.stand);
    }
    const ended = new Promise((resolve) => trace.once("Tracing.tracingComplete", resolve));
    await trace.send("Tracing.end");
    await ended;
    const asked = Math.min(...events.filter(({ name }) => name.endsWith("DoLinkProgram")).map(({ ts }) => ts));
    const places = events.filter(({ name }) => name.startsWith("AT ")).sort((a, b) => b.ts - a.ts);
    const made = events.filter(({ name }) => name === "cache_miss").sort((a, b) => a.ts - b.ts);
    const after = made.filter(({ ts }) => ts >= asked).map(({ ts }) => places.find((place) => place.ts <= ts)?.name.slice(3) ?? "the loading");
    if (made.length === 0) throw new Error("no program was seen at all: is Mesa installed?");
    console.log(`${width}: ${made.length - after.length} before the scene asks for its programs, ${after.length} after${after.length > 0 ? `, at ${after.join(", ")}` : ""}`);
    if (after.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

const screen = spawn("Xvfb", [display, "-screen", "0", "2000x1200x24"], { stdio: "ignore" });
const server = await ensureServer(Number(args.port), args.reuse);
try {
  await Promise.all(args.widths.split(",").map((width) => measure(Number(width))));
} finally {
  stopServer(server);
  screen.kill();
}
