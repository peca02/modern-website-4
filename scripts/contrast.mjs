// The contrast of every row of text against what is really behind it: the scene, the scrims and the page.
//
//   node scripts/contrast.mjs --widths 1440,375 --at 2.1,2.62,5.55 [--tier high] [--port 3120] [--reuse] [--all]
//
// Run it after `npm run build`. Like scripts/frames.mjs it drives the page's clock and draws one frame a position, in full
// motion. It finds the rows of text that show, shoots the page with its text made transparent, and compares each row's
// colour with the pixels in its box: the median, and the edge that 92 % of them keep clear of (the brightest for light
// text, the darkest for dark). It prints the chapters' texts, labels and fixed elements whose worst row stays under
// 4.5:1 (3:1 from 24 px), or all of them with --all, and always exits with 0: text that is leaving and captions that
// straddle light and dark are judged by whoever reads it (docs/SESSION_SUMMARY.md says which are known).
import { chromium } from "playwright";
import { takeOver } from "./lib/clock.mjs";
import { decodePng } from "./lib/png.mjs";
import { ensureServer, pageScrollAt, stopServer } from "./lib/server.mjs";

const heights = { 375: 812, 768: 1024, 1024: 768, 1440: 900, 1920: 1080 };
const share = 0.92;

const args = { widths: "1440,375", at: "0", tier: "high", port: "3120", reuse: false, all: false };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  const key = argv[i].replace(/^--/, "");
  if (!(key in args)) throw new Error(`unknown option ${argv[i]}`);
  args[key] = key === "reuse" || key === "all" ? true : argv[++i];
}

const linear = (value) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Runs in the page: draws one frame and returns the rows of text that show, each with its element's name. */
async function rowsOfText() {
  const control = window.__frames;
  await control.native();
  control.skip = false;
  control.frame(0);
  control.skip = true;
  const opacity = (element) => {
    let total = 1;
    for (let e = element; e; e = e.parentElement) {
      const style = getComputedStyle(e);
      if (style.visibility === "hidden") return 0;
      total *= Number(style.opacity);
    }
    return total;
  };
  const nameOf = (element) => {
    const label = element.closest("[data-anchor-label]");
    if (label) return `label ${label.dataset.anchorLabel}`;
    // <html> carries data-chapter too.
    const chapter = element.closest("section[data-chapter]");
    if (chapter) return chapter.dataset.chapter;
    if (element.closest("[data-light-label]")) return "light label";
    if (element.closest("header nav")) return "chapter scale";
    if (element.closest("header button")) return "chapters button";
    if (element.closest("footer")) return "footer";
    return element.closest("header") ? "wordmark" : "page";
  };
  const rows = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const element = node.parentElement;
    if (!node.data.trim() || element.closest("script, style, .sr-only") || opacity(element) < 0.5) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const style = getComputedStyle(element);
    for (const box of range.getClientRects()) {
      if (box.bottom <= 0 || box.top >= innerHeight || box.width <= 2) continue;
      rows.push({
        name: nameOf(element),
        text: node.data.trim().slice(0, 24),
        colour: style.color.match(/[\d.]+/g).slice(0, 3).map(Number),
        size: Number.parseFloat(style.fontSize),
        left: Math.max(Math.floor(box.left), 0),
        top: Math.max(Math.floor(box.top), 0),
        right: Math.min(Math.ceil(box.right), innerWidth),
        bottom: Math.min(Math.ceil(box.bottom), innerHeight),
      });
    }
  }
  return { story: document.documentElement.dataset.story, rows };
}

function measure(image, row) {
  const values = [];
  for (let y = row.top; y < row.bottom; y += 1) {
    for (let x = row.left; x < row.right; x += 1) {
      const i = (y * image.width + x) * image.channels;
      values.push(luminance(image.pixels[i], image.pixels[i + 1], image.pixels[i + 2]));
    }
  }
  if (values.length === 0) return null;
  values.sort((a, b) => a - b);
  const text = luminance(...row.colour);
  const at = (part) => values[Math.min(Math.floor(values.length * part), values.length - 1)];
  return { median: contrast(text, at(0.5)), worst: contrast(text, at(text > 0.2 ? share : 1 - share)) };
}

async function check(width, height, positions) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.addInitScript(takeOver);
    await page.goto(`http://localhost:${args.port}/?tier=${args.tier}`);
    await page.evaluate(async () => {
      const { dataset } = document.documentElement;
      while ((dataset.parts ?? dataset.scene) !== "ready" || !dataset.load?.includes("fonts") || !dataset.storyBounds) {
        if (dataset.scene === "failed") throw new Error("the scene failed");
        window.__frames.skip = dataset.scene === "ready";
        await window.__frames.run(0, 1);
      }
      window.__frames.skip = true;
    });
    const bounds = (await page.getAttribute("html", "data-story-bounds")).split(",").map(Number);
    for (const position of positions) {
      await page.evaluate(async (y) => {
        window.scrollTo(0, y);
        await window.__frames.run(0, 2);
        await window.__frames.run(100, 60);
      }, pageScrollAt(bounds, position, height));
      const { story, rows } = await page.evaluate(rowsOfText);
      const style = await page.addStyleTag({
        content: "body * { color: transparent !important; } [data-anchor-label] > *, [data-light-label] svg { visibility: hidden !important; }",
      });
      const image = decodePng(await page.screenshot({ timeout: 120_000 }));
      await style.evaluate((element) => element.remove());
      const groups = new Map();
      for (const row of rows) {
        const got = measure(image, row);
        if (!got) continue;
        const large = row.size >= 24;
        const key = `${row.name}${large ? " (large)" : ""}`;
        const before = groups.get(key);
        if (!before || got.worst < before.worst) groups.set(key, { ...got, need: large ? 3 : 4.5, text: row.text });
      }
      const shown = [...groups].filter(([, { worst, need }]) => args.all || worst < need);
      const report = shown.map(([name, { median, worst, need, text }]) => `${worst < need ? "BELOW " : ""}${name} ${worst.toFixed(1)}, median ${median.toFixed(1)} ("${text}")`);
      console.log(`${width}, story ${story}: ${report.length > 0 ? report.join("; ") : "all text keeps its contrast"}`);
    }
  } finally {
    await browser.close();
  }
}

const server = await ensureServer(Number(args.port), args.reuse);
try {
  for (const entry of args.widths.split(",")) {
    const [width, height] = entry.split("x").map(Number);
    await check(width, height || heights[width] || Math.round(width * 0.625), args.at.split(",").map(Number));
  }
} finally {
  stopServer(server);
}
