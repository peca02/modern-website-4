// Whole pages where the live scene does not show: one per chapter with its fallback drawing, and the footer.
//
//   node scripts/fallback.mjs --case nogl [--size 1440x900] [--dsf 1] [--chapters rooms,climb] [--port 3101] [--reuse]
//
// Cases: nogl (no WebGL, full motion, each chapter where its text stands), still (no WebGL, reduced motion, ordinary flow), nojs (no
// JavaScript), lost (the scene on the lowest tier, its context lost at the first chapter of the list). Run `npm run build`
// first. Nothing draws on the CPU but in the case lost, so a run takes seconds and four go side by side over one server
// (--reuse). Files go to shots/<case>-<size>-<chapter>.png.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { ensureServer, openPage, pageScrollAt, root, stopServer } from "./lib/server.mjs";

/** A story position in each chapter at which its text, the control's included, stands. */
const places = { "low-water": 0.5, foundation: 1.62, courses: 2.7, shaft: 3.6, rooms: 4.3, lantern: 5.6, climb: 6.4, night: 7.5, "first-light": 8.78, landfall: 9.6, holdfast: 10.8, footer: 12 };

const args = { case: "nogl", size: "1440x900", dsf: "1", chapters: Object.keys(places).join(","), port: "3101", reuse: false };
for (let i = 2; i < process.argv.length; i += 1) {
  const key = process.argv[i].replace(/^--/, "");
  if (!(key in args)) throw new Error(`unknown option ${process.argv[i]}`);
  args[key] = key === "reuse" ? true : process.argv[++i];
}
if (!["nogl", "still", "nojs", "lost"].includes(args.case)) throw new Error(`no case ${args.case}`);
const [width, height] = args.size.split("x").map(Number);
const phone = width < 800 && height > width;
const scripted = args.case !== "nojs";

/** Scrolls there and waits until neither the story nor any text or drawing changes. */
async function settleAt(page, place) {
  const bounds = (await page.getAttribute("html", "data-story-bounds")).split(",").map(Number);
  await page.evaluate((y) => window.scrollTo(0, y), Math.round(pageScrollAt(bounds, place, height)));
  const state = () =>
    page.evaluate(() => document.documentElement.dataset.story + Array.from(document.querySelectorAll("[data-text], [data-drawing]"), (element) => getComputedStyle(element).opacity).join());
  for (let last = "", same = 0; same < 4; ) {
    await page.waitForTimeout(120);
    const now = await state();
    same = now === last ? same + 1 : 0;
    last = now;
  }
}

const server = await ensureServer(Number(args.port), args.reuse);
const browser = await chromium.launch({ args: args.case === "lost" ? [] : ["--disable-webgl", "--disable-3d-apis"] });
try {
  mkdirSync(`${root}/shots`, { recursive: true });
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: Number(args.dsf),
    hasTouch: phone,
    isMobile: phone,
    javaScriptEnabled: scripted,
    reducedMotion: args.case === "still" ? "reduce" : "no-preference",
  });
  const page = await context.newPage();
  if (args.case === "lost") {
    await page.addInitScript(() => {
      const contexts = [];
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
        const made = getContext.call(this, kind, ...rest);
        if (kind === "webgl2" && made) contexts.push(made);
        return made;
      };
      // The scene first tries whether there is WebGL on a canvas of its own, which never stands in the page.
      window.__loseContext = () => contexts.findLast((made) => made.canvas.isConnected).getExtension("WEBGL_lose_context").loseContext();
    });
  }
  await page.goto(`http://localhost:${args.port}/${args.case === "lost" ? "?tier=minimal&clock=0" : ""}`);
  if (scripted) await page.waitForSelector(openPage, { state: "attached", timeout: 120_000 });
  for (const [index, id] of args.chapters.split(",").entries()) {
    if (!(id in places)) throw new Error(`no chapter ${id}`);
    if (args.case === "nogl" || args.case === "lost") await settleAt(page, places[id]);
    else {
      await page.evaluate((chapter) => (chapter === "footer" ? window.scrollTo(0, document.body.scrollHeight) : document.getElementById(chapter).scrollIntoView()), id);
      await page.waitForTimeout(250);
    }
    if (args.case === "lost" && index === 0) {
      await page.evaluate(() => window.__loseContext());
      await page.waitForSelector('html[data-scene="failed"]', { state: "attached", timeout: 30_000 });
      await page.waitForTimeout(600);
    }
    const file = `shots/${args.case}-${args.size}-${id}.png`;
    await page.screenshot({ path: `${root}/${file}`, timeout: 60_000 });
    console.log(file);
  }
} finally {
  await browser.close();
  stopServer(server);
}
