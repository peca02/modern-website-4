// Walks through the site's behaviour in headless Chromium and reports each check as passed or failed.
//
//   node scripts/flow.mjs [--only stone] [--port 3101] [--reuse]
//
// Starts `next start` on the port (run `npm run build` first) like scripts/shots.mjs. Checks that only concern the DOM
// run without WebGL, so frames stay fast on the CPU; the scene's answer is judged in shots. Every check waits for a
// state on <html> or on an element, never for a fixed time. Exits with 1 when any check fails.
//
// The checks so far (phase 2 starts this script; phase 12 completes it with PROMPT.md §9.10):
//   stone: "Lower the stone" waits until the stone hangs; it follows the stone as it lowers itself and sets itself by
//   the chapter's end without input; arrow keys, Page Down, Home and End move it (down lowers, Home sets) and it never
//   holds the stone higher than the story has lowered it; a pointer drag and a touch drag lower it without scrolling
//   the page; keyboard focus shows the ring; scrolling back to where the stone does not hang resets it; with reduced
//   motion it changes between hanging and set without travel.
//   readings: the readings in Courses step up when the control sets the stone (one more stone, the closing stone's
//   weight, the top at the solid base's top), the light label appears when the readings' top clears high water, reads
//   the same height and goes again when the story scrolls back below that, and the labels that follow the scene stay
//   hidden without it.
import { chromium } from "playwright";
import { highWater } from "../lib/lighthouse/tide.ts";
import { closingStone, courses, solidTop } from "../lib/lighthouse/tower.ts";
import { ensureServer, scrollToStory, stopServer } from "./lib/server.mjs";

function parseArgs(argv) {
  const args = { only: null, port: 3101, reuse: false };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i].replace(/^--/, "");
    if (key === "reuse") args.reuse = true;
    else args[key] = argv[++i];
  }
  return { ...args, port: Number(args.port) };
}

const args = parseArgs(process.argv.slice(2));
const results = [];

function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "pass" : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`);
}

// Mirrors lib/beats.ts thresholds and lib/build.ts closingProgress and closingHeight.
const stoneAutoStart = 2.6;
const stoneAutoSet = 2.85;
const auto = (position) => Math.min(Math.max((position - stoneAutoStart) / (stoneAutoSet - stoneAutoStart), 0), 1);
const heightText = (progress) =>
  progress >= 1 ? "Set in its seat" : `Hanging ${(1.7 + (0.05 - 1.7) * progress).toFixed(2)} m above its seat`;

async function open(browser, { reducedMotion = "no-preference", hasTouch = false, viewport = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion, hasTouch });
  const page = await context.newPage();
  page.on("pageerror", (error) => console.error(`page error: ${error.message}`));
  await page.goto(`http://localhost:${args.port}/?tier=minimal&clock=0`, { waitUntil: "load" });
  await page.waitForSelector('html[data-load~="fonts"][data-story-bounds]', { timeout: 60_000 });
  return { context, page };
}

/** The control's state as the visitor and assistive technology meet it. */
async function stoneState(page) {
  return page.evaluate(() => {
    const input = document.querySelector('[data-stone-control] input[type="range"]');
    return {
      value: Number(input.value),
      text: input.getAttribute("aria-valuetext"),
      disabled: input.disabled,
      story: Number(document.documentElement.dataset.story),
    };
  });
}

/**
 * Waits until the control's value (0 set to 100 hanging) is within one step of `value` and its value text has caught up
 * with it (the control updates on the next frame), or 10 s have passed; the caller's check then reports the state.
 * `exact`: the stone comes to rest on a whole step (keys), so wait for that step's own text, not a frame of the tween
 * on the way to it.
 */
async function waitForValue(page, value, exact = false) {
  await page
    .waitForFunction(
      ([goal, exactText]) => {
        const input = document.querySelector('[data-stone-control] input[type="range"]');
        const now = Number(input.value);
        const text = input.getAttribute("aria-valuetext") ?? "";
        if (Math.abs(now - goal) > 1) return false;
        const metres = now === 0 ? 0 : 0.05 + 1.65 * (now / 100);
        if (exactText) return text === (now === 0 ? "Set in its seat" : `Hanging ${metres.toFixed(2)} m above its seat`);
        const shown = text.startsWith("Set") ? 0 : Number(text.match(/[\d.]+/)?.[0] ?? NaN);
        return Math.abs(shown - metres) <= 0.02;
      },
      [value, exact],
      { polling: 50, timeout: 10_000 },
    )
    .catch(() => undefined);
}

async function stoneChecks(browser) {
  const { context, page } = await open(browser);
  const box = page.locator("[data-stone-control]");

  await scrollToStory(page, 2.3);
  let state = await stoneState(page);
  check("stone waits before it hangs", state.disabled && state.text === "Last stone not yet lifted" && state.value === 100, JSON.stringify(state));

  await scrollToStory(page, 2.725);
  state = await stoneState(page);
  const halfway = Math.round(100 * (1 - auto(state.story)));
  check(
    "stone lowers itself with the story",
    !state.disabled && Math.abs(state.value - halfway) <= 1 && state.text === heightText(auto(state.story)),
    JSON.stringify(state),
  );

  await scrollToStory(page, 2.62);
  const start = Math.round(100 * (1 - auto(2.62)));
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.matches('[data-stone-control] input[type="range"]') ?? false);
  const ring = await box.evaluate((element) => getComputedStyle(element).outlineWidth);
  state = await stoneState(page);
  check("stone takes keyboard focus with a visible ring", focused && ring === "2px" && Math.abs(state.story - 2.62) < 0.01, `ring ${ring}, story ${state.story}`);

  for (let i = 0; i < 5; i += 1) await page.keyboard.press("ArrowDown");
  await waitForValue(page, start - 5, true);
  state = await stoneState(page);
  check("stone arrow keys lower it", Math.abs(state.value - (start - 5)) <= 1 && state.text === heightText(1 - state.value / 100), JSON.stringify(state));

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await waitForValue(page, start - 3, true);
  check("stone arrow keys raise it", Math.abs((await stoneState(page)).value - (start - 3)) <= 1);

  await page.keyboard.press("PageDown");
  await waitForValue(page, start - 13, true);
  check("stone Page Down lowers it a tenth", Math.abs((await stoneState(page)).value - (start - 13)) <= 1);

  await page.keyboard.press("End");
  await waitForValue(page, start);
  state = await stoneState(page);
  check("stone End lifts it no higher than the story has lowered it", Math.abs(state.value - start) <= 1, JSON.stringify(state));

  await page.keyboard.press("Home");
  await waitForValue(page, 0);
  state = await stoneState(page);
  check("stone Home sets it", state.value === 0 && state.text === "Set in its seat", JSON.stringify(state));

  // A pointer drag: from the top of the box to its middle, then on past its bottom (the pointer is captured).
  await page.keyboard.press("End");
  await waitForValue(page, start);
  const rect = await box.boundingBox();
  const x = rect.x + rect.width / 2;
  await page.mouse.move(x, rect.y + 2);
  await page.mouse.down();
  await page.mouse.move(x, rect.y + rect.height * 0.5, { steps: 6 });
  await waitForValue(page, 50);
  const middle = await stoneState(page);
  await page.mouse.move(x, rect.y + rect.height + 24, { steps: 6 });
  await page.mouse.up();
  await waitForValue(page, 0);
  state = await stoneState(page);
  check(
    "stone pointer drag lowers it",
    Math.abs(middle.value - 50) <= 1 && state.value === 0 && Math.abs(state.story - 2.62) < 0.01,
    `middle ${middle.value}, end ${state.value}, story ${state.story}`,
  );

  // Scrolling back to where the stone does not hang resets it; forward again it follows the story untouched.
  await scrollToStory(page, 2.45);
  state = await stoneState(page);
  const waiting = state.disabled && state.value === 100 && state.text === "Last stone not yet lifted";
  await scrollToStory(page, 2.62);
  state = await stoneState(page);
  check("stone resets when scrolled back above where it hangs", waiting && Math.abs(state.value - start) <= 1, JSON.stringify(state));

  await scrollToStory(page, 2.95);
  state = await stoneState(page);
  check("stone sets itself by the chapter's end", state.value === 0 && state.text === "Set in its seat" && state.disabled, JSON.stringify(state));
  await context.close();

  // Touch: a drag down the box on a touch screen lowers the stone and does not scroll the page.
  {
    const { context: touchContext, page: touchPage } = await open(browser, { hasTouch: true });
    await scrollToStory(touchPage, 2.62);
    const touchBox = await touchPage.locator("[data-stone-control]").boundingBox();
    const cdp = await touchContext.newCDPSession(touchPage);
    const tx = touchBox.x + touchBox.width / 2;
    const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: tx, y }] });
    await touch("touchStart", touchBox.y + 2);
    for (let i = 1; i <= 8; i += 1) await touch("touchMove", touchBox.y + 2 + ((touchBox.height * 0.75 - 2) * i) / 8);
    await touch("touchEnd");
    await waitForValue(touchPage, 25);
    const touched = await stoneState(touchPage);
    check("stone touch drag lowers it without scrolling", Math.abs(touched.value - 25) <= 1 && Math.abs(touched.story - 2.62) < 0.01, JSON.stringify(touched));
    await touchContext.close();
  }

  // Reduced motion: no pins; the stone is hanging or set, never in between.
  {
    const { context: stillContext, page: stillPage } = await open(browser, { reducedMotion: "reduce" });
    const motion = await stillPage.getAttribute("html", "data-motion");
    await scrollToStory(stillPage, 2.72);
    let still = await stoneState(stillPage);
    const hanging = still.value === 100 && still.text === heightText(0);
    await stillPage.locator('[data-stone-control] input[type="range"]').focus();
    await stillPage.keyboard.press("ArrowDown");
    await waitForValue(stillPage, 0);
    still = await stoneState(stillPage);
    const set = still.value === 0 && still.text === "Set in its seat";
    await stillPage.keyboard.press("ArrowUp");
    await waitForValue(stillPage, 100);
    still = await stoneState(stillPage);
    check(
      "stone with reduced motion changes between hanging and set",
      motion === "still" && hanging && set && still.value === 100 && still.text === heightText(0),
      `motion ${motion}, ${JSON.stringify(still)}`,
    );
    await stillContext.close();
  }
}

/** The readings as the DOM shows them, and the light label's text and state once its fade has finished. */
async function readingsState(page) {
  await page
    .waitForFunction(
      () => {
        const style = getComputedStyle(document.querySelector("[data-light-label]"));
        return (style.visibility === "visible" && style.opacity === "1") || (style.visibility === "hidden" && style.opacity === "0");
      },
      undefined,
      { polling: 50, timeout: 10_000 },
    )
    .catch(() => undefined);
  return page.evaluate(() => {
    const value = (term) => document.querySelector(`[data-reading="${term}"]`)?.textContent ?? "";
    const label = document.querySelector("[data-light-label]");
    return {
      story: Number(document.documentElement.dataset.story),
      top: value("top"),
      stones: value("stones"),
      weight: value("weight"),
      range: value("range"),
      label: label.textContent,
      labelShown: getComputedStyle(label).visibility === "visible",
    };
  });
}

const number = (text) => Number(text.replace(/[^\d.]/g, ""));
const aboveText = (metres) => `${metres.toFixed(1)} m above high water`;

async function readingsChecks(browser) {
  const { context, page } = await open(browser);

  // The light label: hidden while high water still covers the top, shown with the same height once it clears.
  await scrollToStory(page, 2.12);
  const below = await readingsState(page);
  await scrollToStory(page, 2.22);
  const above = await readingsState(page);
  const metres = above.top.match(/^([\d.]+) m above/)?.[1];
  check(
    "light label appears when the top clears high water",
    below.top.endsWith("below high water") && !below.labelShown && above.labelShown && metres !== undefined && above.label === `Unlit ${metres}m`,
    `below ${JSON.stringify(below)}, above ${JSON.stringify(above)}`,
  );
  await scrollToStory(page, 2.12);
  const back = await readingsState(page);
  check("light label goes when the story scrolls back below that", !back.labelShown, JSON.stringify(back));

  // The readings step up when the visitor sets the stone ahead of the story.
  await scrollToStory(page, 2.7);
  const hanging = await readingsState(page);
  await page.locator('[data-stone-control] input[type="range"]').focus();
  await page.keyboard.press("Home");
  await page
    .waitForFunction((stones) => document.querySelector('[data-reading="stones"]')?.textContent !== stones, hanging.stones, { timeout: 10_000 })
    .catch(() => undefined);
  const set = await readingsState(page);
  const closingTop = aboveText(solidTop - highWater);
  check(
    "readings step up when the control sets the stone",
    hanging.top === aboveText((courses[closingStone.course - 1]?.top ?? 0) - highWater) &&
      number(set.stones) === number(hanging.stones) + 1 &&
      Math.abs(number(set.weight) - (number(hanging.weight) + closingStone.weight)) <= 1 &&
      set.top === closingTop &&
      set.label === `Unlit ${(solidTop - highWater).toFixed(1)}m` &&
      number(set.range) > number(hanging.range),
    `hanging ${JSON.stringify(hanging)}, set ${JSON.stringify(set)}`,
  );

  // Without WebGL no point is projected, so no label that follows the scene shows.
  await scrollToStory(page, 1.4);
  const hidden = await page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-anchor-label]")).every((label) => getComputedStyle(label).visibility === "hidden"),
  );
  check("labels stay hidden without the scene", hidden && (await page.getAttribute("html", "data-scene")) === "failed");
  await context.close();
}

const suites = { stone: stoneChecks, readings: readingsChecks };
const server = await ensureServer(args.port, args.reuse);
// Without WebGL the scene fails over to the page colour and frames stay fast; these checks concern the DOM.
const browser = await chromium.launch({ args: ["--disable-webgl", "--disable-3d-apis"] });
try {
  for (const [name, run] of Object.entries(suites)) {
    if (args.only && args.only !== name) continue;
    try {
      await run(browser);
    } catch (error) {
      check(`${name} (stopped)`, false, error.message.split("\n")[0]);
    }
  }
} finally {
  await browser.close();
  stopServer(server);
}

const failed = results.filter((result) => !result.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
