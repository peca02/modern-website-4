// Walks through the site's behaviour in headless Chromium and reports each check as passed or failed.
//
//   node scripts/flow.mjs [--only stone] [--port 3101] [--reuse]
//
// Starts `next start` on the port (run `npm run build` first) like scripts/shots.mjs. Checks that only concern the DOM
// run without WebGL, so frames stay fast on the CPU; the scene's answer is judged in shots. Every check waits for a
// state on <html> or on an element, never for a fixed time. Exits with 1 when any check fails.
//
// The checks so far (phase 2 starts this script; phase 12 completes it with PROMPT.md §9.10):
//   texts: every text stands in its place: through every change of text, down and back, at a visitor's pace, flying past
//   and turning back in the middle of one, no text on screen moves, no two chapters' texts and no two of a chapter's
//   lines that take turns show together, and wherever the scroll rests one whole text stands, on a wide screen with the
//   smooth scroll and on a phone without it; a text that is out takes no pointer; and in the browser's own frames of a
//   smooth scroll no row of text jumps by a pixel, at a display scale of 125 % and at 100 %.
//   entrances: how the texts come and go: each by its own motion (rows sliding in from both sides, a rise from below a
//   waterline, out of the depth and past the camera, under a beam), the rows of an entrance those the browser lays at
//   rest, at five widths; each stands whole at the end without a style or an element left over, scrolling back too, where
//   the climb's lines come back from the camera; a window that changes its width ends them; a jump and reduced motion
//   play none; a screen reader's names stay the same.
//   lines: each line of the chapters' text shows at its moment (lib/beats.ts moments, read from there) and only then,
//   down the page and back up, none over another where they take turns, without moving the title; every chapter's text
//   fits one screen; the served HTML holds every line under one h1, ten h2 and five h3; the hero's tide reading falls to
//   low water; with reduced motion every line shows, one under another.
//   stone: "Lower the stone" waits until the stone hangs; it follows the stone as it lowers itself and sets itself by
//   the chapter's end without input; arrow keys, Page Down, Home and End move it (down lowers, Home sets) and it never
//   holds the stone higher than the story has lowered it; a pointer drag and a touch drag lower it without scrolling
//   the page; keyboard focus shows the ring; scrolling back to where the stone does not hang resets it; with reduced
//   motion it changes between hanging and set without travel.
//   crank: "Wind the clockwork" is closed (aria-disabled) with its value text until First light's camera has arrived; it follows the
//   keeper's winding; it takes keyboard focus with a visible ring; arrow keys wind it both ways, Page Up and Down by a
//   tenth, Home and End; it never lets the clockwork run below the keeper's winding; a pointer turning clockwise round
//   the dial winds a quarter a turn and counter-clockwise lets it back; a touch drag round it winds without scrolling
//   the page; scrolling back above First light resets it; at full it stays full and is closed; with reduced motion
//   its drawing changes without travel and the keeper's winding jumps from run down to full.
//   light: the climax and the light label in First light, without the scene: the label builds up with the keeper's
//   winding ("Unlit 39.5m", "F W 42m" from a third, "Fl W 42m" from two thirds, the full notation at full) and with
//   the crank's keys back and forth before full; End winds it full and the title goes from light to bold over the
//   flash's decay while the label shows the full notation; the keeper's full does the same; scrolling back above First
//   light resets both; with reduced motion the title changes at once.
//   landfall: "Which one is Holdfast?" is closed until the ship's rail is reached; the group is named by the question
//   and each option described by its light's rhythm; Tab, Space, the arrow keys, a click on an option's text and a tap
//   choose; each wrong light gives its own line, on one line on a phone and without moving the title; the right one is
//   final, keeps the focus, takes the page to the tower unless the visitor scrolls first, and holds past the story's turn; the question is over once the story has turned the ship and
//   opens again before it; scrolling back above Landfall forgets the answer; with reduced motion it answers too.
//   holdfast: the keeper's log line is hidden through the storm, shows from the calm on, goes again on scrolling back and
//   never moves the title; it stays in the accessibility tree while hidden; the story reaches 11 with the page's last
//   screen height below it, the text gone as the footer comes in, in full motion and in flow; with reduced motion the
//   line always shows.
//   readings: the readings in Courses step up when the control sets the stone (one more stone, the closing stone's
//   weight, the top at the solid base's top), the light label appears when the readings' top clears high water, reads
//   the same height and goes again when the story scrolls back below that, and the labels that follow the scene stay
//   hidden without it.
//   header: the wordmark, the skip link, the chapter scale and the jump: the links and their names, the current chapter and
//   the scale's fill; a name shows on hover and on focus; a click jumps through the fog to the chapter's start without
//   running the story between, gives the chapter the focus and leaves the page answering a single scroll; a jump past the
//   climax changes the title at once, one into First light or Landfall begins it anew; the keys (Enter on a link, the skip
//   link); a click with a modifier stays the browser's; a page opened at a chapter's link starts there; on a phone the
//   button opens the list, which takes the focus order after it, and Esc, Close and a chosen chapter close it; with
//   reduced motion the page jumps at once.
//   tab: Tab alone, from the top of the page, goes through the header and all three controls, the page going to where each
//   answers, and back with Shift; from near by it scrolls there; a control lets the focus go once the story leaves its part
//   or the crank is full, and the arrow keys scroll again; a closed control ignores its keys and a click.
//   reload: a page reloaded, or come back to with back and forward, opens where it was left: past the first chapters,
//   where the browser alone cannot reach, twice in a row without creeping, on a slow device without gliding there, over the footer, on a phone, with reduced
//   motion, in a window of another size (the same story position), past the climax with the title bold and the notation
//   full at once, and it answers the first scroll; a fresh visit starts at the start or at its link's chapter.
//   nojs: the page without JavaScript, wide and on a phone: one h1, ten h2, five h3 in order, every line and reading shown,
//   no control, Landfall's answer in words; the chapter links lead to their chapters, from the scale at the margin or from
//   the list in the page above the story; nothing wider than the screen. And with JavaScript: the landmarks, the footer
//   under the story's end with nothing in it that takes the focus, the light label clear under its text on a phone, and the
//   answer kept from the page.
import { chromium } from "playwright";
import { highWater } from "../lib/lighthouse/tide.ts";
import "./lib/alias.mjs";
import { closingStone, courses, solidTop } from "../lib/lighthouse/tower.ts";
import { decodePng } from "./lib/png.mjs";
import { ensureServer, scrollToStory, stopServer } from "./lib/server.mjs";

const { chapterIds, moments, screensBetween, textChapterAt, textSpan, thresholds } = await import("../lib/beats.ts");
const { chapterTitles, site } = await import("../lib/content.ts");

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

/**
 * Moves the keyboard to the first control after the start of the chapter on screen, as a visitor does: the skip link gives
 * the chapter the focus, and Tab goes on from there.
 */
async function tabToControl(page) {
  await page.evaluate(() => document.activeElement?.blur());
  await page.locator('header a[href="#story"]').focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
}

/** The control's state as the visitor and assistive technology meet it. */
async function stoneState(page) {
  return page.evaluate(() => {
    const input = document.querySelector('[data-stone-control] input[type="range"]');
    return {
      value: Number(input.value),
      text: input.getAttribute("aria-valuetext"),
      closed: input.getAttribute("aria-disabled") === "true",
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
  check("stone waits before it hangs", state.closed && state.text === "Last stone not yet lifted" && state.value === 100, JSON.stringify(state));

  await scrollToStory(page, 2.725);
  state = await stoneState(page);
  const halfway = Math.round(100 * (1 - auto(state.story)));
  check(
    "stone lowers itself with the story",
    !state.closed && Math.abs(state.value - halfway) <= 1 && state.text === heightText(auto(state.story)),
    JSON.stringify(state),
  );

  await scrollToStory(page, 2.62);
  const start = Math.round(100 * (1 - auto(2.62)));
  await tabToControl(page);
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
  const waiting = state.closed && state.value === 100 && state.text === "Last stone not yet lifted";
  await scrollToStory(page, 2.62);
  state = await stoneState(page);
  check("stone resets when scrolled back above where it hangs", waiting && Math.abs(state.value - start) <= 1, JSON.stringify(state));

  await scrollToStory(page, 2.95);
  state = await stoneState(page);
  check("stone sets itself by the chapter's end", state.value === 0 && state.text === "Set in its seat" && state.closed, JSON.stringify(state));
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

// Mirrors lib/beats.ts thresholds (crankEnabled, crankAutoStart, crankAutoWound), lib/build.ts crankPerTurn and
// crankWound, and lib/content.ts crankControl.
// First light is 4.42 screen heights: the rise 0.4875, the visitor's window 1.0075, the keeper's winding 1.755, then 1.17.
const crankEnabled = 8 + 0.4875 / 4.42;
const crankAutoStart = 8 + 1.495 / 4.42;
const crankAutoWound = 8 + 3.25 / 4.42;
const crankPerTurn = 25;
const keeper = (position) => 100 * Math.min(Math.max((position - crankAutoStart) / (crankAutoWound - crankAutoStart), 0), 1);
const crankText = (percent) =>
  percent <= 0 ? "Clockwork run down" : percent >= 100 ? "Clockwork fully wound" : `Clockwork wound ${percent} percent`;

/** The crank as the visitor and assistive technology meet it, and the arm's turn as drawn. */
async function crankState(page) {
  return page.evaluate(() => {
    const control = document.querySelector("[data-crank-control]");
    const input = control.querySelector('input[type="range"]');
    return {
      value: Number(input.value),
      text: input.getAttribute("aria-valuetext"),
      closed: input.getAttribute("aria-disabled") === "true",
      arm: control.querySelector("line").getAttribute("transform") ?? "",
      story: Number(document.documentElement.dataset.story),
    };
  });
}

/** Waits until the crank's value is exactly `value` and its value text has caught up with it, or 10 s have passed. */
async function waitForCrank(page, value) {
  await page
    .waitForFunction(
      ([goal, text]) => {
        const input = document.querySelector('[data-crank-control] input[type="range"]');
        return Number(input.value) === goal && input.getAttribute("aria-valuetext") === text;
      },
      [value, crankText(value)],
      { polling: 50, timeout: 10_000 },
    )
    .catch(() => undefined);
}

/** A pointer turning round the dial's centre from twelve o'clock, `turns` of a turn (negative counter-clockwise). */
async function turnMouse(page, box, turns) {
  const rect = await box.boundingBox();
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const steps = Math.round(24 * Math.abs(turns));
  const point = (i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * turns * i) / steps;
    return [cx + 30 * Math.cos(angle), cy + 30 * Math.sin(angle)];
  };
  await page.mouse.move(...point(0));
  await page.mouse.down();
  for (let i = 1; i <= steps; i += 1) await page.mouse.move(...point(i));
  await page.mouse.up();
}

async function crankChecks(browser) {
  const { context, page } = await open(browser);
  const box = page.locator("[data-crank-control]");

  await scrollToStory(page, crankEnabled - 0.06);
  let state = await crankState(page);
  check("crank waits until the camera has arrived", state.closed && state.value === 0 && state.text === "Clockwork run down", JSON.stringify(state));

  await scrollToStory(page, 8.54);
  state = await crankState(page);
  const wound = Math.floor(keeper(state.story) + 1e-6);
  check(
    "crank follows the keeper's winding",
    !state.closed && state.value === wound && state.text === crankText(wound) && wound > 30 && wound < 70,
    JSON.stringify(state),
  );

  await scrollToStory(page, 8.2);
  await tabToControl(page);
  const focused = await page.evaluate(() => document.activeElement?.matches('[data-crank-control] input[type="range"]') ?? false);
  const ring = await box.evaluate((element) => getComputedStyle(element).outlineWidth);
  state = await crankState(page);
  check("crank takes keyboard focus with a visible ring", focused && ring === "2px" && !state.closed && state.value === 0, `ring ${ring}, ${JSON.stringify(state)}`);

  for (let i = 0; i < 5; i += 1) await page.keyboard.press("ArrowRight");
  await waitForCrank(page, 5);
  const up = await crankState(page);
  await page.keyboard.press("ArrowLeft");
  await waitForCrank(page, 4);
  const back = await crankState(page);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await waitForCrank(page, 5);
  state = await crankState(page);
  check("crank arrow keys wind it both ways", up.value === 5 && back.value === 4 && state.value === 5 && state.text === crankText(5), `${up.value}, ${back.value}, ${JSON.stringify(state)}`);

  await page.keyboard.press("PageUp");
  await waitForCrank(page, 15);
  const pageUp = await crankState(page);
  await page.keyboard.press("PageDown");
  await waitForCrank(page, 5);
  state = await crankState(page);
  check("crank Page Up and Page Down wind it a tenth", pageUp.value === 15 && state.value === 5, `${pageUp.value}, ${state.value}`);

  await page.keyboard.press("Home");
  await waitForCrank(page, 0);
  state = await crankState(page);
  check("crank Home lets it run down", state.value === 0 && state.text === "Clockwork run down" && !state.closed, JSON.stringify(state));

  // A pointer turning round the dial: a turn clockwise winds a quarter, a turn back lets it go again.
  await turnMouse(page, box, 1);
  await waitForCrank(page, crankPerTurn);
  const wound1 = await crankState(page);
  const arm1 = Number(wound1.arm.match(/^rotate\(([\d.e-]+) /)?.[1] ?? NaN);
  await turnMouse(page, box, -1);
  await waitForCrank(page, 0);
  state = await crankState(page);
  check(
    "crank pointer turn winds a quarter clockwise and lets it back counter-clockwise",
    wound1.value === crankPerTurn && Math.min(arm1, 360 - arm1) < 0.01 && state.value === 0 && Math.abs(state.story - 8.2) < 0.01,
    `turned ${wound1.value} (arm ${arm1}°), back ${state.value}, story ${state.story}`,
  );

  // Never below the keeper's winding: Home there leaves the keeper's share, and a turn back stops at it.
  await scrollToStory(page, 8.54);
  await box.locator('input[type="range"]').focus();
  const floor = (await crankState(page)).value;
  await page.keyboard.press("PageUp");
  await waitForCrank(page, floor + 10);
  const above = await crankState(page);
  await page.keyboard.press("Home");
  await waitForCrank(page, floor);
  const home = await crankState(page);
  await turnMouse(page, box, -0.5);
  await waitForCrank(page, floor);
  state = await crankState(page);
  check(
    "crank never runs below the keeper's winding",
    floor > 0 && above.value === floor + 10 && home.value === floor && state.value === floor,
    `floor ${floor}, above ${above.value}, home ${home.value}, turned back ${state.value}`,
  );

  // Scrolling back above First light resets it; forward again it follows the keeper untouched.
  await scrollToStory(page, 8.2);
  await box.locator('input[type="range"]').focus();
  await page.keyboard.press("PageUp");
  await page.keyboard.press("PageUp");
  await waitForCrank(page, 20);
  const before = await crankState(page);
  await scrollToStory(page, 7.9);
  const above9 = await crankState(page);
  await scrollToStory(page, 8.2);
  state = await crankState(page);
  check(
    "crank resets when scrolled back above First light",
    before.value === 20 && above9.closed && above9.value === 0 && above9.text === "Clockwork run down" && state.value === 0 && !state.closed,
    `before ${before.value}, above ${JSON.stringify(above9)}, again ${JSON.stringify(state)}`,
  );

  // Full: End winds it full and it stays full, closed, until the story goes back above First light.
  await box.locator('input[type="range"]').focus();
  await page.keyboard.press("End");
  await page.waitForFunction(() => document.querySelector('[data-crank-control] input[type="range"]').getAttribute("aria-disabled") === "true", undefined, { timeout: 10_000 }).catch(() => undefined);
  const full = await crankState(page);
  await scrollToStory(page, 8.25);
  const held = await crankState(page);
  check(
    "crank at full stays full and is closed",
    full.value === 100 && full.closed && full.text === "Clockwork fully wound" && held.value === 100 && held.closed,
    `${JSON.stringify(full)}, ${JSON.stringify(held)}`,
  );

  await scrollToStory(page, 7.9);
  await scrollToStory(page, 8.9);
  const keeperFull = await crankState(page);
  await scrollToStory(page, 8.54);
  state = await crankState(page);
  check(
    "crank is wound full by the keeper and stays full",
    keeperFull.value === 100 && keeperFull.closed && state.value === 100 && state.closed,
    `${JSON.stringify(keeperFull)}, back ${JSON.stringify(state)}`,
  );
  await context.close();

  // Touch: three quarters of a turn round the dial winds without scrolling the page.
  {
    const { context: touchContext, page: touchPage } = await open(browser, { hasTouch: true });
    await scrollToStory(touchPage, 8.2);
    const rect = await touchPage.locator("[data-crank-control]").boundingBox();
    const cdp = await touchContext.newCDPSession(touchPage);
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    const touch = (type, angle) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: cx + 30 * Math.cos(angle), y: cy + 30 * Math.sin(angle) }],
      });
    await touch("touchStart", -Math.PI / 2);
    for (let i = 1; i <= 18; i += 1) await touch("touchMove", -Math.PI / 2 + (1.5 * Math.PI * i) / 18);
    await touch("touchEnd");
    const expected = Math.floor(0.75 * crankPerTurn);
    await waitForCrank(touchPage, expected);
    const touched = await crankState(touchPage);
    check("crank touch drag winds it without scrolling", touched.value === expected && Math.abs(touched.story - 8.2) < 0.01, JSON.stringify(touched));
    await touchContext.close();
  }

  // Reduced motion: no pins; the dial jumps to the winding, and the keeper's winding has no travel.
  {
    const { context: stillContext, page: stillPage } = await open(browser, { reducedMotion: "reduce" });
    const motion = await stillPage.getAttribute("html", "data-motion");
    await scrollToStory(stillPage, 8.54);
    const runDown = await crankState(stillPage);
    await stillPage.locator('[data-crank-control] input[type="range"]').focus();
    await stillPage.keyboard.press("PageUp");
    await stillPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const jumped = await crankState(stillPage);
    await scrollToStory(stillPage, 8.9);
    const still = await crankState(stillPage);
    check(
      "crank with reduced motion changes without travel",
      motion === "still" &&
        runDown.value === 0 &&
        !runDown.closed &&
        jumped.value === 10 &&
        jumped.arm === `rotate(${(360 * 10) / crankPerTurn} 56 56)` &&
        still.value === 100 &&
        still.closed,
      `motion ${motion}, ${JSON.stringify(runDown)}, ${JSON.stringify(jumped)}, ${JSON.stringify(still)}`,
    );
    await stillContext.close();
  }
}

// Mirrors lib/content.ts lightLabel with the model's figures (lib/light.ts notation) and app/globals.css's weights.
const unlitDeck = "Unlit 39.5m";
const fixedLight = "F W 42m";
const flashingLight = "Fl W 42m";
const fullNotation = "Fl(3) W 15s 42m 24M";
const lightWeight = 300;
const boldWeight = 700;

/** Waits until the light label's fade has finished, then reads it and First light's title as the visitor sees them. */
async function lightState(page) {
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
    const label = document.querySelector("[data-light-label]");
    return {
      story: Number(document.documentElement.dataset.story),
      label: label.textContent,
      labelShown: getComputedStyle(label).visibility === "visible",
      weight: Number(getComputedStyle(document.getElementById("first-light-title")).fontWeight),
    };
  });
}

/** Waits until First light's title has the weight, or 10 s have passed. */
async function waitForWeight(page, weight) {
  await page
    .waitForFunction((goal) => Number(getComputedStyle(document.getElementById("first-light-title")).fontWeight) === goal, weight, {
      polling: 50,
      timeout: 10_000,
    })
    .catch(() => undefined);
}

/** Waits until the light label reads the text, or 10 s have passed (its text changes on the next ticker frame). */
async function waitForLabel(page, text) {
  await page
    .waitForFunction((goal) => document.querySelector("[data-light-label]").textContent === goal, text, { polling: 50, timeout: 10_000 })
    .catch(() => undefined);
}

/** First light's title weight on each of the next `frames` animation frames. */
async function weightsOver(page, frames) {
  return page.evaluate(
    (count) =>
      new Promise((resolve) => {
        const title = document.getElementById("first-light-title");
        const weights = [];
        const step = () => {
          weights.push(Number(getComputedStyle(title).fontWeight));
          if (weights.length >= count) resolve(weights);
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    frames,
  );
}

async function lightChecks(browser) {
  const { context, page } = await open(browser);
  const field = page.locator('[data-crank-control] input[type="range"]');

  // The keeper's winding: unlit below a third, fixed from a third, flashing from two thirds, the full notation at full.
  const stages = [];
  for (const position of [8.4, 8.54, 8.68, 8.75]) {
    await scrollToStory(page, position);
    if (position === 8.75) await waitForWeight(page, boldWeight);
    stages.push(await lightState(page));
  }
  check(
    "light label builds up with the keeper's winding",
    stages.every((state) => state.labelShown) &&
      stages.map((state) => state.label).join(" | ") === [unlitDeck, fixedLight, flashingLight, fullNotation].join(" | ") &&
      stages.slice(0, 3).every((state) => state.weight === lightWeight) &&
      stages[3].weight === boldWeight,
    JSON.stringify(stages),
  );

  // Back above First light: the crank resets, and with it the title and the label.
  await scrollToStory(page, 7.9);
  await waitForWeight(page, lightWeight);
  const above = await lightState(page);
  await scrollToStory(page, 8.2);
  const again = await lightState(page);
  check(
    "climax resets when scrolled back above First light",
    above.weight === lightWeight && again.weight === lightWeight && again.labelShown && again.label === unlitDeck,
    `above ${JSON.stringify(above)}, again ${JSON.stringify(again)}`,
  );

  // The crank's keys, back and forth before full.
  await field.focus();
  for (let i = 0; i < 4; i += 1) await page.keyboard.press("PageUp");
  await waitForCrank(page, 40);
  await waitForLabel(page, fixedLight);
  const fixed = await lightState(page);
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("PageUp");
  await waitForCrank(page, 70);
  await waitForLabel(page, flashingLight);
  const flashing = await lightState(page);
  for (let i = 0; i < 4; i += 1) await page.keyboard.press("PageDown");
  await waitForCrank(page, 30);
  await waitForLabel(page, unlitDeck);
  const back = await lightState(page);
  check(
    "light label follows the crank back and forth before full",
    fixed.label === fixedLight && flashing.label === flashingLight && back.label === unlitDeck && [fixed, flashing, back].every((state) => state.labelShown && state.weight === lightWeight),
    `${JSON.stringify(fixed)}, ${JSON.stringify(flashing)}, ${JSON.stringify(back)}`,
  );

  // End: the climax. The title goes bold over the flash's decay, not at once, and the label shows the full notation.
  await page.keyboard.press("End");
  const during = await weightsOver(page, 30);
  await waitForWeight(page, boldWeight);
  await waitForLabel(page, fullNotation);
  const full = await lightState(page);
  const between = during.filter((weight) => weight > lightWeight && weight < boldWeight);
  check(
    "End plays the climax: the title goes bold over the flash's decay and the label shows the full notation",
    between.length > 0 && full.weight === boldWeight && full.label === fullNotation && full.labelShown,
    `weights on the way ${between.length} of ${during.length} (${during.slice(0, 8).map((weight) => weight.toFixed(0)).join(", ")}…), ${JSON.stringify(full)}`,
  );
  await context.close();

  // Reduced motion: the title changes at once, by the visitor's End and by the keeper's full. In flow the label gives
  // way to the text at 8.2, so it is read at the keeper's full.
  {
    const { context: stillContext, page: stillPage } = await open(browser, { reducedMotion: "reduce" });
    await scrollToStory(stillPage, 8.2);
    const before = await lightState(stillPage);
    await stillPage.locator('[data-crank-control] input[type="range"]').focus();
    await stillPage.keyboard.press("End");
    const jumped = await weightsOver(stillPage, 3);
    await scrollToStory(stillPage, 7.9);
    const reset = await weightsOver(stillPage, 3);
    await scrollToStory(stillPage, 8.76);
    const keeper = await weightsOver(stillPage, 3);
    const keeperState = await lightState(stillPage);
    check(
      "climax with reduced motion changes the title at once",
      before.weight === lightWeight &&
        jumped[2] === boldWeight &&
        reset.at(-1) === lightWeight &&
        keeper.every((weight) => weight === boldWeight) &&
        keeperState.label === fullNotation,
      `before ${JSON.stringify(before)}, End ${jumped.join(", ")}, reset ${reset.join(", ")}, keeper ${keeper.join(", ")} ${JSON.stringify(keeperState)}`,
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

// Mirrors lib/beats.ts landfallScreens: the visitor stands at the rail from here, and without an answer the story turns
// the ship over this span.
const landfallLength = 1.8 + 1.895 + 0.455;
const aboard = 9 + 1.8 / landfallLength;
const landfallTurn = [9 + (1.8 + 1.44) / landfallLength, 9 + (1.8 + 1.8625) / landfallLength];
// Mirrors lib/beats.ts holdfastAt: a fraction of the last chapter's base length, and from where the storm starts to pass
// everything 0.55 screen heights later.
const holdfastLength = 3.25 + 0.9 + 0.55;
const holdfastAt = (fraction) => 10 + (fraction * (3.25 + 0.9) + (fraction < 0.48 ? 0 : 0.55)) / holdfastLength;
// thresholds.tower: the way back from the ship ends here.
const tower = holdfastAt((1.8 - 0.455) / (3.25 + 0.9));
const landfallLines = {
  occulting: "That light burns, then goes dark. Count again.",
  group: "That light flashes twice. Count again.",
  right: "That is Holdfast. The bow turns to safe water.",
};

/** The question as the visitor and assistive technology meet it: the chosen light (0 to 2, from the left; null for none). */
async function landfallState(page) {
  return page.evaluate(() => {
    const options = Array.from(document.querySelectorAll('[data-landfall-control] input[type="radio"]'));
    const chosen = options.findIndex((option) => option.checked);
    return {
      chosen: chosen < 0 ? null : chosen,
      focused: options.indexOf(document.activeElement),
      closed: options.map((option) => option.disabled || option.getAttribute("aria-disabled") === "true"),
      line: document.querySelector('[data-landfall-control] [role="status"]').textContent,
      story: Number(document.documentElement.dataset.story),
    };
  });
}

/** Waits until the chosen light, its line and which options are closed read so, or 10 s have passed. */
async function waitForLandfall(page, chosen, line, closed) {
  await page
    .waitForFunction(
      ([index, text, off]) => {
        const options = Array.from(document.querySelectorAll('[data-landfall-control] input[type="radio"]'));
        return (
          options.findIndex((option) => option.checked) === (index ?? -1) &&
          document.querySelector('[data-landfall-control] [role="status"]').textContent === text &&
          options.every((option, i) => (option.disabled || option.getAttribute("aria-disabled") === "true") === off[i])
        );
      },
      [chosen, line, closed],
      { polling: 50, timeout: 10_000 },
    )
    .catch(() => undefined);
  const state = await landfallState(page);
  const ok = state.chosen === chosen && state.line === line && state.closed.every((value, i) => value === closed[i]);
  return { ok, state, detail: JSON.stringify(state) };
}

const openAll = [false, false, false];
const shutAll = [true, true, true];
const latched = [true, true, false];

async function landfallChecks(browser) {
  const { context, page } = await open(browser);
  const options = page.locator('[data-landfall-control] input[type="radio"]');

  await scrollToStory(page, aboard - 0.02);
  let got = await waitForLandfall(page, null, "", shutAll);
  check("landfall waits until the ship's rail is reached", got.ok, got.detail);

  const session = await context.newCDPSession(page);
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  await session.detach();
  const radios = nodes.filter((node) => node.role?.value === "radio").map((node) => `${node.name?.value}: ${node.description?.value}`);
  const named = nodes.some((node) => node.role?.value === "group" && node.name?.value === "Three lights on the horizon. Which one is Holdfast?");
  check(
    "landfall names the question and describes each light's rhythm",
    named &&
      radios.join(" | ") ===
        "The light on the left: Steady, dark for 2 seconds in every 8. | The light in the middle: Two flashes every 10 seconds. | The light on the right: Three flashes every 15 seconds.",
    radios.join(" | "),
  );

  await scrollToStory(page, 9.6);
  got = await waitForLandfall(page, null, "", openAll);
  check("landfall answers at the rail", got.ok, got.detail);

  await tabToControl(page);
  const ring = await options.first().evaluate((element) => getComputedStyle(element).outlineWidth);
  got = await waitForLandfall(page, null, "", openAll);
  check("landfall takes keyboard focus with a visible ring and no choice", got.ok && got.state.focused === 0 && ring === "2px", `ring ${ring}, ${got.detail}`);

  // The title above must not move when a line appears.
  const titleTop = () => page.locator("#landfall-title").evaluate((element) => element.getBoundingClientRect().top);
  const before = await titleTop();
  await page.keyboard.press("Space");
  got = await waitForLandfall(page, 0, landfallLines.occulting, openAll);
  check("landfall Space chooses the left light and says why not", got.ok, got.detail);
  check("landfall's line moves nothing", Math.abs((await titleTop()) - before) < 0.5);

  await page.keyboard.press("ArrowDown");
  got = await waitForLandfall(page, 1, landfallLines.group, openAll);
  check("landfall an arrow key chooses the middle light and says why not", got.ok, got.detail);

  await page.keyboard.press("ArrowDown");
  got = await waitForLandfall(page, 2, landfallLines.right, latched);
  check("landfall the right light latches and keeps the focus", got.ok && got.state.focused === 2, got.detail);
  // Not ArrowUp: with one option left it scrolls the page, whose smooth end would undo the next scroll here.
  await page.keyboard.press("ArrowRight");
  await options.first().click({ force: true });
  got = await waitForLandfall(page, 2, landfallLines.right, latched);
  check("landfall the right answer is final", got.ok, got.detail);

  await scrollToStory(page, 9.95);
  got = await waitForLandfall(page, 2, landfallLines.right, latched);
  check("landfall keeps the right answer past the story's turn", got.ok, got.detail);

  await scrollToStory(page, 8.95);
  got = await waitForLandfall(page, null, "", shutAll);
  await scrollToStory(page, 9.6);
  const again = await waitForLandfall(page, null, "", openAll);
  check("landfall forgets the answer above the chapter", got.ok && again.ok, again.detail);

  // A pointer on an option's text, then the story's own turn.
  await page.getByText("The light in the middle", { exact: true }).click();
  got = await waitForLandfall(page, 1, landfallLines.group, openAll);
  check("landfall a click on an option's text chooses it", got.ok, got.detail);
  await scrollToStory(page, landfallTurn[1] + 0.01);
  got = await waitForLandfall(page, 1, "", shutAll);
  check("landfall is over once the story has turned the ship", got.ok, got.detail);
  await scrollToStory(page, landfallTurn[0] - 0.02);
  got = await waitForLandfall(page, 1, landfallLines.group, openAll);
  check("landfall opens again when the story comes back before the turn", got.ok, got.detail);
  await page.getByText("The light on the right", { exact: true }).click();
  got = await waitForLandfall(page, 2, landfallLines.right, latched);
  check("landfall a click on the right light latches", got.ok, got.detail);

  // The ship turns and gathers way, then the page scrolls itself to the tower.
  await page
    .waitForFunction((goal) => Math.abs(Number(document.documentElement.dataset.story) - goal) < 0.003, tower, { polling: 100, timeout: 30_000 })
    .catch(() => undefined);
  got = await waitForLandfall(page, 2, landfallLines.right, latched);
  check("landfall the right answer takes the page to the tower", Math.abs(got.state.story - tower) < 0.003 && got.ok, got.detail);

  // Its last moments would fight the scroll back; after them the page answers a single scroll again.
  await page.waitForTimeout(500);
  await scrollToStory(page, 8.95);
  await scrollToStory(page, 9.6);
  await page.getByText("The light on the right", { exact: true }).click();
  await waitForLandfall(page, 2, landfallLines.right, latched);
  await page.mouse.wheel(0, -60);
  // The passage would be over 8 s after the answer: nothing on the page tells that it will not come, so wait past it.
  await page.waitForTimeout(9_000);
  got = await waitForLandfall(page, 2, landfallLines.right, latched);
  check("landfall a visitor who scrolls first keeps the scroll", got.ok && got.state.story > 9.58 && got.state.story < 9.6, got.detail);
  await context.close();

  {
    const { context: touchContext, page: touchPage } = await open(browser, { hasTouch: true, viewport: { width: 375, height: 812 } });
    await scrollToStory(touchPage, 9.6);
    const heights = await touchPage.locator("[data-landfall-control] label").evaluateAll((labels) => labels.map((label) => label.getBoundingClientRect().height));
    await touchPage.getByText("The light on the left", { exact: true }).tap();
    const touched = await waitForLandfall(touchPage, 0, landfallLines.occulting, openAll);
    const lines = await touchPage.locator('[data-landfall-control] [role="status"]').evaluate((element) => {
      const { height } = element.getBoundingClientRect();
      return height / Number.parseFloat(getComputedStyle(element).lineHeight);
    });
    check("landfall a tap chooses on a phone, its line on one line", touched.ok && lines < 1.5 && heights.every((height) => height >= 40), `${touched.detail}, rows ${heights.join(", ")}, ${lines.toFixed(2)} lines`);
    await touchPage.getByText("The light on the right", { exact: true }).tap();
    const right = await waitForLandfall(touchPage, 2, landfallLines.right, latched);
    const rightLines = await touchPage.locator('[data-landfall-control] [role="status"]').evaluate((element) => element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight));
    check("landfall the right answer's line stays on one line on a phone", right.ok && rightLines < 1.5, `${rightLines.toFixed(2)} lines`);
    await touchContext.close();
  }

  const { context: stillContext, page: still } = await open(browser, { reducedMotion: "reduce" });
  await scrollToStory(still, 9.6);
  await still.locator('[data-landfall-control] input[type="radio"]').first().focus();
  await still.keyboard.press("ArrowUp");
  got = await waitForLandfall(still, 2, landfallLines.right, latched);
  check("landfall with reduced motion the right answer latches too", got.ok, got.detail);
  await stillContext.close();
}

// Mirrors lib/beats.ts thresholds.calm.
const calm = holdfastAt(0.69);

/** Holdfast's log line once its fade has come to rest (or 10 s have passed), and the title and where it stands. */
async function holdfastState(page, opacity) {
  await page
    .waitForFunction(
      (goal) => document.documentElement.dataset.texts === "settled" && getComputedStyle(document.querySelector('[data-moment="calm"] [data-text]')).opacity === goal,
      String(opacity),
      { polling: 50, timeout: 10_000 },
    )
    .catch(() => undefined);
  return page.evaluate(() => ({
    opacity: Number(getComputedStyle(document.querySelector('[data-moment="calm"] [data-text]')).opacity),
    title: Number(getComputedStyle(document.querySelector("#holdfast-title")).opacity),
    titleTop: document.querySelector("#holdfast-title").getBoundingClientRect().top,
    story: Number(document.documentElement.dataset.story),
  }));
}

/** The story's bounds in the last chapter and how far the page scrolls beyond the story's end, in screen heights. */
async function holdfastSpan(page) {
  return page.evaluate(() => {
    const bounds = document.documentElement.dataset.storyBounds.split(",").map(Number);
    const screens = (pixels) => pixels / window.innerHeight;
    return {
      length: screens(bounds.at(-1) - bounds.at(-2)),
      after: screens(document.documentElement.scrollHeight - window.innerHeight - bounds.at(-1)),
    };
  });
}

async function holdfastChecks(browser) {
  const line = ["02:10", ". The storm has passed. The light keeps its rhythm."];
  const { context, page } = await open(browser);

  await scrollToStory(page, holdfastAt(0.4));
  const stormy = await holdfastState(page, 0);
  check("holdfast the log line is hidden in the storm", stormy.opacity === 0, JSON.stringify(stormy));

  const session = await context.newCDPSession(page);
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  await session.detach();
  check("holdfast a screen reader still reads the hidden line", line.every((part) => nodes.some((node) => !node.ignored && node.name?.value.trim() === part.trim())));

  await scrollToStory(page, calm - 0.01);
  const before = await holdfastState(page, 0);
  await scrollToStory(page, holdfastAt(0.74));
  const calmed = await holdfastState(page, 1);
  check("holdfast the log line shows from the calm on", before.opacity === 0 && calmed.opacity === 1, `${JSON.stringify(before)}, ${JSON.stringify(calmed)}`);
  check("holdfast the log line moves no title", Math.abs(calmed.titleTop - stormy.titleTop) < 0.5, `${stormy.titleTop} and ${calmed.titleTop}`);

  await scrollToStory(page, holdfastAt(0.6));
  const back = await holdfastState(page, 0);
  check("holdfast the log line goes on scrolling back into the storm", back.opacity === 0, JSON.stringify(back));

  await scrollToStory(page, 11);
  const end = await holdfastState(page, 0);
  const span = await holdfastSpan(page);
  check(
    "holdfast takes its whole length and the story reaches its end, its text gone",
    end.story === 11 && Math.abs(span.length - holdfastLength) < 0.01 && Math.abs(span.after) < 0.01 && end.opacity === 0 && end.title === 0,
    `${JSON.stringify(end)}, ${JSON.stringify(span)}`,
  );
  await context.close();

  const { context: stillContext, page: still } = await open(browser, { reducedMotion: "reduce" });
  await scrollToStory(still, holdfastAt(0.4));
  const stillStorm = await holdfastState(still, 1);
  await scrollToStory(still, 11);
  const stillEnd = await holdfastState(still, 1);
  const stillSpan = await holdfastSpan(still);
  check("holdfast with reduced motion the log line always shows", stillStorm.opacity === 1 && stillEnd.opacity === 1, `${JSON.stringify(stillStorm)}, ${JSON.stringify(stillEnd)}`);
  check("holdfast in flow the story ends with the chapter, not with the page", stillEnd.story === 11 && Math.abs(stillSpan.after - 0.5) < 0.01, JSON.stringify(stillSpan));
  await stillContext.close();
}

/** Which texts should show at a story position: the standing chapter's, inside their moments, and First light's by the keeper's winding. */
function textsDue(position) {
  const wound = position >= thresholds.crankAutoWound;
  const chapter = textChapterAt(position);
  return {
    chapter: position < textSpan(chapter)[1] ? chapter : null,
    moments: Object.fromEntries(
      Object.entries(moments).map(([id, [from, to]]) => {
        const inState = id === "winding" ? !wound : id === "rhythm" ? wound : true;
        return [id, position >= from && position < to && inState];
      }),
    ),
  };
}

/** Every text, inside every moment. */
const allDue = { chapter: "all", moments: Object.fromEntries(Object.keys(moments).map((id) => [id, true])) };

/**
 * Waits until every text shows or hides as it should and none is on its way (or 10 s have passed) and returns those that do
 * not, any that stand over one another, and any on which its motion has left a style or an element. First light's title
 * keeps the weight it is given.
 */
async function textsAstray(page, due) {
  const astray = (goal) => {
    const name = (text) => `${text.closest("section[data-chapter]").dataset.chapter} "${text.textContent.slice(0, 20)}"`;
    const stands = (text) => {
      for (let round = text.closest("[data-moment]"); round; round = round.parentElement.closest("[data-moment]")) if (!goal.moments[round.dataset.moment]) return false;
      return goal.chapter === "all" || text.closest("section[data-chapter]").dataset.chapter === goal.chapter;
    };
    const texts = Array.from(document.querySelectorAll("[data-text]"));
    const wrong = texts.filter((text) => getComputedStyle(text).opacity !== (stands(text) ? "1" : "0")).map(name);
    const shown = texts.filter((text) => getComputedStyle(text).opacity !== "0").map((text) => ({ text, box: text.getBoundingClientRect() }));
    const over = shown.flatMap(({ text, box }, i) =>
      shown
        .slice(i + 1)
        .filter((other) => other.box.top < box.bottom - 1 && box.top < other.box.bottom - 1)
        .map((other) => `${name(text)} over ${name(other.text)}`),
    );
    const left = shown
      .filter(({ text }) => (text.getAttribute("style") ?? "").replace(/font-weight: \d+;/, "").trim() !== "" || (text.matches('h1 *, h2, h3, p') && text.querySelector("div")))
      .map(({ text }) => `${name(text)} left with ${text.getAttribute("style")}`);
    const moving = document.documentElement.dataset.texts === "settled" ? [] : ["texts on their way"];
    return [...wrong, ...over, ...left, ...moving];
  };
  await page.waitForFunction(`(${astray})(${JSON.stringify(due)}).length === 0`, undefined, { polling: 50, timeout: 10_000 }).catch(() => undefined);
  return page.evaluate(astray, due);
}

/**
 * Scrolls the page through a list of stops, frame by frame, `seconds` from each to the next, and waits after the last
 * until the texts have come to rest. Records on every frame the texts that show with their opacity and how far the column
 * of each has moved on screen (a text itself moves only as it comes and goes), and returns what no visitor may see: a
 * column that moves, a text at rest anywhere but in its place, two that take turns showing together, and a page at rest
 * without one whole text.
 */
async function rideThrough(page, stops, seconds) {
  return page.evaluate(
    async ([offsets, duration]) => {
      const texts = Array.from(document.querySelectorAll("[data-text]"), (element) => {
        const chapter = element.closest("section[data-chapter]");
        const moments = [];
        for (let round = element.closest("[data-moment]"); round; round = round.parentElement.closest("[data-moment]")) moments.push(round);
        // What takes turns with others in one place: each child of a cell (components/Turns.tsx) holds one of them.
        const turn = moments.at(-1) && getComputedStyle(moments.at(-1).parentElement).display === "grid" ? moments.at(-1) : null;
        const column = chapter.querySelector("[data-text-column]");
        // At rest where the ride starts, so in its place, whether it shows or not.
        return { element, chapter: chapter.dataset.chapter, stage: chapter.querySelector("[data-stage]"), column, turn, top: column.getBoundingClientRect().top, place: element.getBoundingClientRect() };
      });
      const faults = new Set();
      const moved = {};
      const story = () => document.documentElement.dataset.story;
      let frames = 0;
      const look = () => {
        frames += 1;
        const showing = texts.filter(({ element, stage }) => Number(getComputedStyle(element).opacity) * Number(getComputedStyle(stage).opacity) > 0);
        for (const text of showing) {
          const by = Math.abs(text.column.getBoundingClientRect().top - text.top);
          if (by > (moved[text.chapter] ?? 0)) moved[text.chapter] = by;
        }
        if (new Set(showing.map(({ chapter }) => chapter)).size > 1) faults.add(`${[...new Set(showing.map(({ chapter }) => chapter))].join(" with ")} at ${story()}`);
        const turns = new Set(showing.map(({ turn }) => turn).filter((turn) => turn));
        if (turns.size > 1) faults.add(`${[...turns].map((turn) => turn.dataset.moment).join(" with ")} at ${story()}`);
        return showing;
      };
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      for (let i = 1; i < offsets.length; i += 1) {
        const started = performance.now();
        for (let share = 0; share < 1; ) {
          share = Math.min((performance.now() - started) / (1000 * duration), 1);
          window.scrollTo(0, offsets[i - 1] + (offsets[i] - offsets[i - 1]) * share);
          await frame();
          look();
        }
      }
      // At rest: the smooth scroll has arrived, no text is on its way and every opacity has stood still for a while.
      let still = 0;
      let last = "";
      const since = performance.now();
      while (still < 15 && performance.now() - since < 8000) {
        await frame();
        const now = `${story()} ${look().map(({ element }) => getComputedStyle(element).opacity).join()}`;
        still = now === last && document.documentElement.dataset.texts === "settled" ? still + 1 : 0;
        last = now;
      }
      const rest = look();
      if (rest.length === 0 || rest.some(({ element }) => getComputedStyle(element).opacity !== "1")) faults.add(`no whole text at rest at ${story()}`);
      if (document.documentElement.dataset.texts !== "settled") faults.add(`texts still on their way at ${story()}`);
      for (const { element, place } of rest) {
        const { left, top } = element.getBoundingClientRect();
        if (Math.abs(left - place.left) > 0.01 || Math.abs(top - place.top) > 0.01) faults.add(`"${element.textContent.slice(0, 20)}" rests ${left - place.left}, ${top - place.top} px off its place`);
      }
      for (const [chapter, by] of Object.entries(moved)) if (by > 0) faults.add(`${chapter} moved by ${by.toFixed(4)} px`);
      return { frames, faults: [...faults] };
    },
    [stops, seconds],
  );
}

/**
 * How far each row of a standing text strays from its place in the frames the browser itself puts on screen during a
 * smooth scroll, in device pixels: a text moved against the scroll stands still by the numbers to a few thousandths of a
 * pixel, and those are enough for a row on the edge between two pixels to jump from one to the other and back.
 */
async function rowsAstray(browser, viewport, scale, positions) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale });
  const page = await context.newPage();
  await page.goto(`http://localhost:${args.port}/?tier=minimal&clock=0`, { waitUntil: "load" });
  await page.waitForSelector('html[data-load~="fonts"][data-story-bounds]', { timeout: 60_000 });
  const session = await context.newCDPSession(page);
  let frames = [];
  session.on("Page.screencastFrame", ({ data, sessionId }) => {
    frames.push(data);
    // One may still arrive while the page closes.
    session.send("Page.screencastFrameAck", { sessionId }).catch(() => undefined);
  });
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  const faults = [];
  let seen = 0;
  for (const position of positions) {
    await scrollToStory(page, position);
    await textsAstray(page, textsDue(position));
    const rows = await page.evaluate((id) => {
      const found = [];
      // The readings' figures change with the scroll.
      for (const text of document.querySelectorAll(`#${id} [data-text]:not(dl)`)) {
        if (getComputedStyle(text).opacity !== "1") continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        for (const box of range.getClientRects()) if (box.width > 8) found.push({ text: text.textContent.slice(0, 16), x: box.left, y: box.top, width: box.width, height: box.height });
      }
      return found;
    }, textChapterAt(position));
    frames = [];
    await session.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    for (const by of [23, 37, 51]) {
      await page.mouse.wheel(0, by);
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(900);
    await session.send("Page.stopScreencast");
    const images = frames.map((data) => decodePng(Buffer.from(data, "base64")));
    seen += images.length;
    const shown = images[0].width / viewport.width;
    /** The middle of the row's ink, against the ground above each column of pixels, which changes with the story's hour. */
    const middle = (image, row) => {
      const left = Math.floor(row.x * shown);
      const top = Math.floor(row.y * shown);
      let ink = 0;
      let sum = 0;
      for (let x = left; x < left + Math.min(row.width * shown, 300); x += 1) {
        const ground = image.pixels[(top * image.width + x) * image.channels];
        for (let y = 0; y < row.height * shown; y += 1) {
          const difference = Math.abs(image.pixels[((top + y) * image.width + x) * image.channels] - ground);
          if (difference <= 40) continue;
          ink += difference;
          sum += difference * y;
        }
      }
      return sum / ink;
    };
    for (const row of rows) {
      const middles = images.map((image) => middle(image, row));
      if (Math.max(...middles) - Math.min(...middles) > 0.3) faults.push(`"${row.text}" at ${position}`);
    }
  }
  await context.close();
  return { faults, seen };
}

async function textsChecks(browser) {
  const screens = [
    ["wide", { viewport: { width: 1440, height: 900 } }],
    ["on a phone", { viewport: { width: 375, height: 812 }, hasTouch: true }],
  ];
  /** Where the texts of a chapter change, in story positions; the last text's end is the footer's. */
  const changes = chapterIds.slice(1).map((id) => textSpan(id)[0]);
  await Promise.all(
    screens.map(async ([name, options]) => {
      const { height } = options.viewport;
      const offset = (position) => Math.round(screensBetween(0, position) * height);
      const ride = async (label, rides) => {
        const { context, page } = await open(browser, options);
        const faults = [];
        let frames = 0;
        for (const [stops, seconds] of rides) {
          await page.evaluate((y) => window.scrollTo(0, y), stops[0]);
          await page.waitForFunction((y) => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector("#smooth-content")).transform).m42 + (getComputedStyle(document.querySelector("#smooth-wrapper")).position === "fixed" ? y : 0)) < 0.5, stops[0], { polling: 50, timeout: 10_000 });
          await page.waitForTimeout(1200);
          await settledTexts(page);
          const got = await rideThrough(page, stops, seconds);
          frames += got.frames;
          faults.push(...got.faults);
        }
        await context.close();
        check(`texts ${label} ${name}`, faults.length === 0, faults.length > 0 ? faults.join("; ") : `${frames} frames`);
      };
      const around = (position) => [offset(position) - 0.3 * height, offset(position) + 0.4 * height];
      const thereAndBack = (list) => list.map((position) => [[around(position)[0], around(position)[1], around(position)[0]], 1.2]);
      const third = Math.ceil(changes.length / 3);
      const end = offset(textSpan("holdfast")[1]) - 2;
      await Promise.all([
        ride("stand still while they change, the first ones", thereAndBack(changes.slice(0, third))),
        ride("stand still while they change, the middle ones", thereAndBack(changes.slice(third, 2 * third))),
        ride("stand still while they change, the last ones", thereAndBack(changes.slice(2 * third))),
        ride("stand still when the page flies past", [[[0, end], 1.5], [[end, 0], 1.5], [[0, end], 5], [[end, 0], 5], [[0, end, 0], 0.05]]),
        ride("stand still when the scroll turns back in the middle of a change", changes.slice(0, 6).map((position) => [[around(position)[0], around(position)[1], around(position)[0], around(position)[1]], 0.15])),
      ]);
    }),
  );

  const { context, page } = await open(browser);
  await scrollToStory(page, 2.7);
  const takes = await page.evaluate(() =>
    Object.fromEntries(Array.from(document.querySelectorAll("section[data-chapter] [data-text-column]"), (column) => [column.closest("section[data-chapter]").dataset.chapter, getComputedStyle(column).pointerEvents])),
  );
  // The centred chapters' text stands on the screen's axis, where the tower stands in the last one.
  const off = [];
  for (const [width, height] of [[1440, 900], [1920, 945], [375, 812]]) {
    const { context, page } = await open(browser, { viewport: { width, height } });
    const columns = await page.evaluate(() => ["climb", "holdfast"].map((id) => document.querySelector(`#${id} [data-text-column]`).getBoundingClientRect()).map(({ left, right }) => (left + right) / 2));
    if (columns.some((middle) => Math.abs(middle - width / 2) > 1)) off.push(`${width}: ${columns.join(" and ")}`);
    await context.close();
  }
  check("texts the climb's and Holdfast's stand on the screen's axis", off.length === 0, off.join("; "));

  const rides = await Promise.all([
    rowsAstray(browser, { width: 1536, height: 730 }, 1.25, [3.4, 6.05]),
    rowsAstray(browser, { width: 1536, height: 730 }, 1.25, [7.4, 9.2]),
    rowsAstray(browser, { width: 1920, height: 945 }, 1, [2.3, 5.3]),
  ]);
  const shaking = rides.flatMap(({ faults }) => faults);
  check("texts no row jumps by a pixel while the page scrolls", shaking.length === 0, shaking.length > 0 ? shaking.join("; ") : `${rides.reduce((sum, { seen }) => sum + seen, 0)} frames`);
  check("texts only the one that stands takes the pointer", Object.entries(takes).every(([id, events]) => events === (id === "courses" ? "auto" : "none")), JSON.stringify(takes));
  await context.close();
}

/** Watches every text frame by frame: by which motions it came or went, and the rows into which a course was parted. */
async function watchEntrances(page) {
  await page.evaluate(() => {
    const seen = new Map();
    window.__entrances = { seen, moving: 0 };
    const step = () => {
      requestAnimationFrame(step);
      if (document.documentElement.dataset.texts !== "moving") return;
      window.__entrances.moving += 1;
      for (const text of document.querySelectorAll("[data-text]")) {
        const { opacity, clipPath, maskImage, fontWeight } = getComputedStyle(text);
        if (Number(opacity) === 0) continue;
        const key = text.closest("[data-moment]")?.dataset.moment ?? "";
        const name = `${text.closest("section[data-chapter]").dataset.chapter} ${key} ${text.tagName}`;
        const got = seen.get(name) ?? { rows: null, sides: "", sideways: false, clip: false, small: false, large: false, mask: false, heavy: false };
        seen.set(name, got);
        const { a, e } = new DOMMatrix(getComputedStyle(text).transform);
        const rows = text.matches("h1 *, h2, h3, p") ? Array.from(text.querySelectorAll("div")) : [];
        if (rows.length > 0) {
          got.rows = rows.map((row) => row.textContent);
          const sides = rows.map((row) => Math.sign(new DOMMatrix(getComputedStyle(row).transform).e));
          if (sides.every((side) => side !== 0)) got.sides = sides.map((side) => (side < 0 ? "l" : "r")).join("");
        }
        if (Math.abs(e) > 0.5) got.sideways = true;
        if (clipPath !== "none") got.clip = true;
        if (a < 0.99) got.small = true;
        if (a > 1.01) got.large = true;
        if (maskImage !== "none") got.mask = true;
        if (Number(fontWeight) > 400 && text.matches("h2")) got.heavy = true;
      }
    };
    step();
  });
  /** What was seen since the last time it was asked, and the rows in which the browser lays every text of plain words that shows now. */
  return () =>
    page.evaluate(() => {
      const { seen, moving } = window.__entrances;
      const got = Object.fromEntries(seen);
      seen.clear();
      window.__entrances.moving = 0;
      const laid = {};
      for (const text of document.querySelectorAll('[data-text="course"]')) {
        const words = text.firstChild;
        if (getComputedStyle(text).opacity !== "1" || !(words instanceof Text) || text.childNodes.length > 1) continue;
        const range = document.createRange();
        const rows = [];
        let row = -Infinity;
        for (let i = 0; i < words.length; i += 1) {
          range.setStart(words, i);
          range.setEnd(words, i + 1);
          const box = Array.from(range.getClientRects()).at(-1);
          if (words.data[i] !== " " && box && box.top > row + 1) {
            row = box.top;
            rows.push("");
          }
          rows[rows.length - 1] += words.data[i];
        }
        laid[`${text.closest("section[data-chapter]").dataset.chapter} ${text.closest("[data-moment]")?.dataset.moment ?? ""} ${text.tagName}`] = rows.map((one) => one.trim());
      }
      return { got, laid, moving };
    });
}

const settledTexts = (page) => page.waitForFunction(() => document.documentElement.dataset.texts === "settled", undefined, { polling: 50, timeout: 10_000 }).catch(() => undefined);

async function entrancesChecks(browser) {
  // Every course by itself: just after each change of text and each moment that brings one, down the page.
  const rising = /-log$|^climb-|^flood$|^calm$/;
  const brings = Object.entries(moments).flatMap(([id, [from]]) => (Number.isFinite(from) && !rising.test(id) ? [from] : []));
  const starts = [...chapterIds.slice(1).map((id) => textSpan(id)[0]), ...brings];
  const stops = [...new Set(starts.map((from) => Number((from + 0.006).toFixed(4))))].sort((a, b) => a - b);
  const sizes = [[1440, 900], [1920, 945], [1024, 768], [768, 1024], [375, 812]];
  const parts = 4;
  const share = Math.ceil(stops.length / parts);
  const rowsWrong = [];
  let rowsSeen = 0;
  const walks = sizes.flatMap(([width, height]) =>
    Array.from({ length: parts }, (_, part) => async () => {
      const { context, page } = await open(browser, { viewport: { width, height } });
      const own = stops.slice(part * share, (part + 1) * share);
      await scrollToStory(page, own[0] - 0.05);
      await settledTexts(page);
      const look = await watchEntrances(page);
      for (const stop of own) {
        await scrollToStory(page, stop);
        await settledTexts(page);
        const { got, laid } = await look();
        for (const [name, { rows, sides }] of Object.entries(got)) {
          if (!rows || !laid[name]) continue;
          rowsSeen += 1;
          if (rows.join("|") !== laid[name].join("|")) rowsWrong.push(`${width} ${name}: ${rows.join(" | ")} for ${laid[name].join(" | ")}`);
          if (sides !== "" && sides !== "lr".repeat(rows.length).slice(0, rows.length)) rowsWrong.push(`${width} ${name}: rows from ${sides}`);
        }
      }
      await context.close();
    }),
  );
  // A few pages at once, so that frames stay fast.
  const queue = [...walks];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let walk = queue.shift(); walk; walk = queue.shift()) await walk();
  }));
  check("entrances every course comes in the rows it stands in", rowsWrong.length === 0 && rowsSeen >= 20 * sizes.length, rowsWrong.length > 0 ? rowsWrong.join("; ") : `${rowsSeen} texts at ${sizes.length} widths`);

  const show = (name, ok, seen) => check(`entrances ${name}`, Boolean(ok), ok ? "" : JSON.stringify(seen));
  /** Goes from one position to the next and returns by which motions the texts named came and went. */
  const kinds = async (page, look, position) => {
    await scrollToStory(page, position);
    await settledTexts(page);
    const wrong = await textsAstray(page, textsDue(Number(await page.getAttribute("html", "data-story"))));
    return { ...(await look()), wrong };
  };
  const names = async (context, page) => {
    const session = await context.newCDPSession(page);
    const { nodes } = await session.send("Accessibility.getFullAXTree");
    await session.detach();
    // The readings and the controls follow the story.
    return nodes.filter((node) => !node.ignored && ["heading", "StaticText"].includes(node.role?.value)).map((node) => node.name.value);
  };

  const { context, page } = await open(browser);
  await scrollToStory(page, 0.6);
  const before = (await names(context, page)).filter((name) => name in Object.fromEntries(Object.values(chapterTitles).map((title) => [title, true])));
  const look = await watchEntrances(page);
  const wrong = [];
  const take = async (position) => {
    const { got, wrong: astray } = await kinds(page, look, position);
    wrong.push(...astray.map((one) => `${position}: ${one}`));
    return got;
  };
  let got = await take(1.95);
  show("Courses: the title, the paragraph and the control slide in, the readings rise", got["courses  H2"]?.rows && got["courses  P"]?.sides.startsWith("lr") && got["courses  DIV"]?.sideways && got["courses  DL"]?.clip && !got["courses  DL"].sideways, got);
  got = await take(5.95);
  show("the climb's title slides in", got["climb climb-title H2"]?.rows && !got["climb climb-title H2"].small, got);
  got = await take(6.2);
  show("the climb: the title passes the camera, the line comes from the depth", got["climb climb-title H2"]?.large && got["climb climb-door P"]?.small && !got["climb climb-door P"].large, got);
  got = await take(6.05);
  show("the climb, scrolling back: the line recedes, the title comes back from the camera", got["climb climb-title H2"]?.large && !got["climb climb-title H2"].small && got["climb climb-door P"]?.small && !got["climb climb-door P"].large, got);
  await take(7.3);
  got = await take(8.99);
  show("Landfall: a beam passes over the title, heavier at first, and the line", got["landfall  H2"]?.mask && got["landfall  H2"].heavy && got["landfall offing P"]?.mask, got);
  got = await take(9.5);
  show("the question comes under the beam as one", got["landfall question FIELDSET"]?.mask && !got["landfall question FIELDSET"].sideways, got);
  check("entrances each text stands whole and bare when it has come", wrong.length === 0, wrong.join("; "));
  await scrollToStory(page, 0.6);
  await settledTexts(page);
  const after = (await names(context, page)).filter((name) => before.includes(name));
  check("entrances the names a screen reader gives stay the same", before.length > 0 && before.join("|") === after.join("|"), `${before.length} and ${after.length}`);

  // In the middle of an entrance: the window's width changes, or the page jumps.
  const middle = async (position) => {
    await scrollToStory(page, position - 0.05);
    await settledTexts(page);
    await page.evaluate((y) => window.scrollTo(0, y), Math.round(screensBetween(0, position + 0.05) * 900));
    await page.waitForFunction(() => document.querySelector("[data-text] div:not([data-text] div div)") !== null && document.documentElement.dataset.texts === "moving", undefined, { polling: "raf", timeout: 10_000 });
  };
  await middle(textSpan("foundation")[0]);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.waitForFunction(() => window.innerWidth === 1200, undefined, { polling: "raf" });
  const resized = await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(document.documentElement.dataset.texts)))));
  check("entrances a window that changes its width ends one under way", resized === "settled", resized);
  await page.setViewportSize({ width: 1440, height: 900 });
  await scrollToStory(page, 0.6);
  await settledTexts(page);
  await look();
  await page.locator('header nav a[href="#shaft"]').click();
  await landed(page, 3);
  const jumped = await look();
  const astray = await textsAstray(page, textsDue(3));
  check("entrances none plays under a jump", jumped.moving === 0 && astray.length === 0, `${jumped.moving} frames; ${astray.join("; ")}`);
  await context.close();

  const { context: stillContext, page: still } = await open(browser, { reducedMotion: "reduce" });
  const lookStill = await watchEntrances(still);
  for (const position of [1.95, 6.2, 9.5]) await scrollToStory(still, position);
  const quiet = await lookStill();
  check("entrances none plays with reduced motion", quiet.moving === 0, `${quiet.moving} frames`);
  await stillContext.close();
}

async function linesChecks(browser) {
  // The HTML as served: one h1, an h2 for every other chapter, h3 inside, and every line in it.
  const html = await (await fetch(`http://localhost:${args.port}/`)).text();
  const headings = Array.from(html.matchAll(/<h([1-6])[ >]/g), ([, level]) => Number(level));
  const counts = [1, 2, 3].map((level) => headings.filter((heading) => heading === level).length);
  check(
    "lines the served HTML has one h1, ten h2, five h3 and skips no level",
    counts.join() === "1,10,5" && headings.length === 16 && headings.every((level, i) => i === 0 || level <= headings[i - 1] + 1),
    headings.join(""),
  );
  const served = Object.keys(moments).filter((id) => !html.includes(`data-moment="${id}"`));
  check("lines every line stands in the served HTML", served.length === 0, served.join(", "));

  // Every line at its moment, and only then: in the middle of its span while its chapter's text stands, and just
  // before the first line of a place that has one, and either side of every change of text, on the way down and back up.
  const middles = Object.entries(moments).flatMap(([, [from, to]]) => {
    if (!Number.isFinite(from)) return [];
    return [(from + Math.min(to, textSpan(chapterIds[Math.floor(from)])[1])) / 2, from - 0.004];
  });
  const changes = chapterIds.flatMap((id) => [textSpan(id)[1] - 0.004, textSpan(id)[1] + 0.004]);
  const down = [...middles, ...changes, 6.05, 8.3, 8.75].sort((a, b) => a - b);
  const walk = async (positions) => {
    const { context, page } = await open(browser);
    const astray = [];
    for (const position of positions) {
      await scrollToStory(page, position);
      const story = Number(await page.getAttribute("html", "data-story"));
      const wrong = await textsAstray(page, textsDue(story));
      if (wrong.length > 0) astray.push(`${story}: ${wrong.join(", ")}`);
    }
    await context.close();
    return astray;
  };
  const parts = 5;
  const share = Math.ceil(down.length / parts);
  const [back, ...forth] = await Promise.all([
    // Wound full, the clockwork stays full until the story is back above First light.
    walk([8.75, 7.9, 6.4, 6.05, 4.3, 4.05, 1.5]),
    ...Array.from({ length: parts }, (_, i) => walk(down.slice(i * share, (i + 1) * share))),
  ]);
  const astray = forth.flat();
  check(`lines each shows at its moment and only then, none over another (${down.length} positions)`, astray.length === 0, astray.join("; "));
  check("lines they go and come again on scrolling back", back.length === 0, back.join("; "));

  // The rooms take turns under a title that stays where it is, on a phone too; every column fits its screen.
  const screens = [[1440, 900], [375, 812], [1024, 768], [1024, 560]];
  await Promise.all(screens.map(async ([width, height]) => {
    const { context, page } = await open(browser, { viewport: { width, height } });
    const titleTop = () => page.locator("#rooms-title").evaluate((element) => element.getBoundingClientRect().top);
    await scrollToStory(page, 4.05);
    const tops = [await titleTop()];
    await scrollToStory(page, 4.4);
    tops.push(await titleTop());
    check(`lines the rooms move no title at ${width} x ${height}`, Math.abs(tops[0] - tops[1]) < 0.5, tops.join(" and "));
    // Measured in its stage, one screen tall while pinned.
    const tall = await page.evaluate(() =>
      Array.from(document.querySelectorAll("section[data-chapter] [data-text-column]")).flatMap((column) => {
        const chapter = column.closest("[data-chapter]");
        const top = column.getBoundingClientRect().top - column.closest("[data-stage]").getBoundingClientRect().top;
        return top < 0 || top + column.offsetHeight > window.innerHeight ? [`${chapter.dataset.chapter} from ${Math.round(top)}, ${column.offsetHeight} tall`] : [];
      }),
    );
    check(`lines every chapter's text fits one screen at ${width} x ${height}`, tall.length === 0, tall.join(", "));
    await context.close();
  }));

  // The hero's tide reading follows the story and says when low water stands.
  const { context, page } = await open(browser);
  const tide = () => page.locator("[data-tide-reading]").textContent();
  const start = await tide();
  await scrollToStory(page, 0.9);
  const low = await tide();
  check("the tide reading falls with the story to low water", start === "Tide 3.6 m above chart datum, falling" && low === "Tide 0.7 m above chart datum, low water", `${start}; ${low}`);
  await context.close();

  const { context: stillContext, page: still } = await open(browser, { reducedMotion: "reduce" });
  const stillAstray = [];
  for (const position of [0, 4.3, 8.8]) {
    await scrollToStory(still, position);
    stillAstray.push(...(await textsAstray(still, allDue)));
  }
  check("lines with reduced motion all show, one under another", stillAstray.length === 0, stillAstray.join(", "));
  await stillContext.close();
}

/** The header and the jump as the visitor and assistive technology meet them. */
async function headerState(page) {
  return page.evaluate(() => {
    const html = document.documentElement;
    const nav = document.querySelector("header nav");
    const current = nav.querySelectorAll('[aria-current="location"]');
    const fills = Array.from(nav.querySelectorAll("[data-fill]"), (fill) => new DOMMatrix(getComputedStyle(fill).transform).d);
    const focused = document.activeElement;
    return {
      story: Number(html.dataset.story),
      current: current.length === 1 ? current[0].hash.slice(1) : `${current.length} current`,
      fill: fills.reduce((sum, share) => sum + share, 0),
      fog: Number(getComputedStyle(document.querySelector("[data-fog]")).opacity),
      focus: focused === document.body ? "" : focused.id || focused.getAttribute("href") || focused.type,
      list: nav.matches(":popover-open"),
      top: document.querySelector("#smooth-wrapper").scrollTop,
    };
  });
}

/** Waits until a jump has landed at a story position and its fog has gone, or 10 s have passed, and returns the state. */
async function landed(page, story) {
  await page
    .waitForFunction(
      (goal) => {
        const { dataset } = document.documentElement;
        return Math.abs(Number(dataset.story) - goal) < 0.002 && getComputedStyle(document.querySelector("[data-fog]")).opacity === "0";
      },
      story,
      { polling: 50, timeout: 10_000 },
    )
    .catch(() => undefined);
  return headerState(page);
}

/** Records every story position and the fog, frame by frame, until the page is told to stop. */
async function recordJump(page) {
  await page.evaluate(() => {
    const track = { on: true, stories: [], fog: 0 };
    window.__track = track;
    const step = () => {
      track.stories.push(Number(document.documentElement.dataset.story));
      track.fog = Math.max(track.fog, Number(getComputedStyle(document.querySelector("[data-fog]")).opacity));
      if (track.on) requestAnimationFrame(step);
    };
    step();
  });
  return () =>
    page.evaluate(() => {
      window.__track.on = false;
      return { stories: [...new Set(window.__track.stories)], fog: window.__track.fog };
    });
}

async function headerChecks(browser) {
  const { context, page } = await open(browser);
  const link = (id) => page.locator(`header nav a[href="#${id}"]`);

  const session = await context.newCDPSession(page);
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  await session.detach();
  const byRole = (role) => nodes.filter((node) => !node.ignored && node.role?.value === role).map((node) => node.name?.value);
  const names = chapterIds.map((id, i) => `${i + 1} ${chapterTitles[id]}`);
  const links = byRole("link");
  check(
    "header names the skip link, the wordmark and the eleven chapters, and no hidden button",
    byRole("navigation").join() === "Chapters" && links.join(" | ") === ["Skip to the story", "Holdfast to the start", ...names].join(" | ") && byRole("button").length === 0,
    `${links.join(" | ")}; buttons ${byRole("button").join(", ")}`,
  );

  await scrollToStory(page, 3.4);
  let state = await headerState(page);
  check("header the scale marks the current chapter and fills as far as the story", state.current === "shaft" && Math.abs(state.fill - state.story) < 0.01, JSON.stringify(state));

  // A chapter's name shows on hover and on keyboard focus, and only then.
  const nameOpacity = (id) => link(id).getByText(chapterTitles[id], { exact: true }).evaluate((element) => Number(getComputedStyle(element.parentElement).opacity));
  const settled = (id, value) => page.waitForFunction(([href, goal]) => getComputedStyle(document.querySelector(`header nav a[href="#${href}"] > span:last-child`)).opacity === goal, [id, value], { timeout: 5_000 }).catch(() => undefined);
  const hidden = await nameOpacity("rooms");
  await link("rooms").hover();
  await settled("rooms", "1");
  const hovered = await nameOpacity("rooms");
  await page.mouse.move(700, 450);
  await settled("rooms", "0");
  const left = await nameOpacity("rooms");
  await page.keyboard.press("Tab");
  const skip = await page.evaluate(() => ({ text: document.activeElement.textContent, opacity: getComputedStyle(document.activeElement).opacity }));
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("Tab");
  await settled("rooms", "1");
  const focused = await nameOpacity("rooms");
  state = await headerState(page);
  check(
    "header a chapter's name shows on hover and on focus, the skip link on focus",
    hidden === 0 && hovered === 1 && left === 0 && focused === 1 && state.focus === "#rooms" && skip.text === "Skip to the story" && skip.opacity === "1" && Math.abs(state.story - 3.4) < 0.002,
    `${hidden}, ${hovered}, ${left}, ${focused}, ${JSON.stringify(skip)}, ${JSON.stringify(state)}`,
  );

  // A click jumps through the fog: no position between is ever shown, and the page answers a single scroll after it.
  const stop = await recordJump(page);
  await link("night").click();
  state = await landed(page, 7);
  const track = await stop();
  check(
    "header a click jumps through the fog to the chapter's start and gives it the focus",
    track.stories.length === 2 && track.fog === 1 && state.current === "night" && state.focus === "night" && state.top === 0 && state.story >= 7,
    `${track.stories.join(", ")}, fog ${track.fog}, ${JSON.stringify(state)}`,
  );
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, 300);
  await page.waitForFunction(() => Number(document.documentElement.dataset.story) > 7.05, undefined, { timeout: 5_000 }).catch(() => undefined);
  state = await headerState(page);
  check("header the page answers the first scroll after a jump", state.story > 7.05 && state.story < 7.3, JSON.stringify(state));

  // Past the climax: the title and the light label stand at their end at once; back into First light everything begins anew.
  await link("landfall").focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Number(document.documentElement.dataset.story) >= 9, undefined, { timeout: 5_000 }).catch(() => undefined);
  const past = await weightsOver(page, 3);
  state = await landed(page, 9);
  const crank = await crankState(page);
  check(
    "header a jump past the climax changes the title at once",
    past.every((weight) => weight === boldWeight) && state.focus === "landfall" && crank.value === 100 && crank.closed,
    `${past.join(", ")}, ${JSON.stringify(state)}, ${JSON.stringify(crank)}`,
  );
  await link("first-light").click();
  await page.waitForFunction(() => Number(document.documentElement.dataset.story) < 8.5, undefined, { timeout: 5_000 }).catch(() => undefined);
  const anew = await weightsOver(page, 3);
  state = await landed(page, 8);
  const rundown = await crankState(page);
  check(
    "header a jump into First light begins it anew",
    anew.every((weight) => weight === lightWeight) && rundown.value === 0 && rundown.text === "Clockwork run down" && state.story >= 8,
    `${anew.join(", ")}, ${JSON.stringify(state)}, ${JSON.stringify(rundown)}`,
  );
  await scrollToStory(page, 9.6);
  await page.getByText("The light on the left", { exact: true }).click();
  await waitForLandfall(page, 0, landfallLines.occulting, openAll);
  await link("landfall").click();
  await landed(page, 9);
  const forgotten = await waitForLandfall(page, null, "", shutAll);
  check("header a jump into Landfall forgets the answer", forgotten.ok, forgotten.detail);

  // The skip link gives the chapter on screen the focus and moves nothing; the wordmark leads to the start.
  await scrollToStory(page, 5.4);
  await page.locator('header a[href="#story"]').focus();
  await page.keyboard.press("Enter");
  const skipped = await headerState(page);
  await page.getByRole("link", { name: "Holdfast to the start" }).click();
  state = await landed(page, 0);
  check(
    "header the skip link focuses the chapter on screen and the wordmark leads to the start",
    skipped.focus === "lantern" && Math.abs(skipped.story - 5.4) < 0.002 && state.story === 0 && state.focus === "low-water",
    `${JSON.stringify(skipped)}, ${JSON.stringify(state)}`,
  );

  // With a modifier the click is the browser's: a new tab, which opens at the chapter's start.
  const [tab] = await Promise.all([context.waitForEvent("page"), link("rooms").click({ modifiers: ["ControlOrMeta"] })]);
  await tab.waitForSelector('html[data-load~="fonts"][data-story-bounds]', { timeout: 60_000 });
  const opened = await landed(tab, 4);
  state = await headerState(page);
  check("header a click with a modifier opens a tab at the chapter's start", state.story === 0 && opened.story >= 4 && opened.story < 4.002 && opened.current === "rooms", `${JSON.stringify(state)}, ${JSON.stringify(opened)}`);
  await context.close();

  // A phone: the button and its list.
  {
    const { context: touchContext, page: phone } = await open(browser, { hasTouch: true, viewport: { width: 375, height: 812 } });
    const button = phone.getByRole("button", { name: "Chapters" });
    await scrollToStory(phone, 1.3);
    await button.focus();
    await phone.keyboard.press("Enter");
    const byKeys = await headerState(phone);
    await phone.keyboard.press("Tab");
    await phone.keyboard.press("Tab");
    const inside = await headerState(phone);
    await phone.keyboard.press("Escape");
    const escaped = await headerState(phone);
    await button.tap();
    const sizes = await phone.locator("header nav a").evaluateAll((all) => all.map((element) => element.getBoundingClientRect().height));
    await phone.getByRole("button", { name: "Close" }).tap();
    const closed = await headerState(phone);
    check(
      "header on a phone the button opens the list by keys and touch, and Esc and Close close it",
      byKeys.list && inside.focus === "#low-water" && !escaped.list && escaped.focus === "button" && !closed.list && sizes.length === 11 && sizes.every((size) => size >= 24),
      `${JSON.stringify(byKeys)}, ${JSON.stringify(inside)}, ${JSON.stringify(escaped)}, ${JSON.stringify(closed)}, parts from ${Math.min(...sizes).toFixed(1)} px`,
    );
    await button.tap();
    await phone.locator('header nav a[href="#climb"]').tap();
    const chosen = await landed(phone, 6);
    check("header on a phone a chapter closes the list and jumps there", !chosen.list && chosen.current === "climb" && chosen.focus === "climb" && chosen.story >= 6, JSON.stringify(chosen));
    await touchContext.close();
  }

  // Reduced motion: at once, the chapter's top at the top of the screen, and First light anew.
  {
    const { context: stillContext, page: still } = await open(browser, { reducedMotion: "reduce" });
    await scrollToStory(still, 8.9);
    const stopStill = await recordJump(still);
    await still.locator('header nav a[href="#first-light"]').click();
    await still.waitForFunction(() => document.activeElement.id === "first-light", undefined, { timeout: 5_000 }).catch(() => undefined);
    const stillTrack = await stopStill();
    const top = await still.locator("#first-light").evaluate((element) => element.getBoundingClientRect().top);
    const stillCrank = await crankState(still);
    check(
      "header with reduced motion the page jumps at once",
      stillTrack.stories.length === 2 && stillTrack.fog === 0 && Math.abs(top) < 1 && stillCrank.value === 0,
      `${stillTrack.stories.join(", ")}, fog ${stillTrack.fog}, top ${top}, ${JSON.stringify(stillCrank)}`,
    );
    await stillContext.close();
  }
}

/** Presses Tab (or Shift+Tab) and waits until the page has come to rest at a story position. */
async function tabAndLand(page, story, key = "Tab") {
  await page.keyboard.press(key);
  return landed(page, story);
}

async function tabChecks(browser) {
  const { context, page } = await open(browser);
  const inControl = (name) => page.evaluate((attribute) => document.activeElement.closest(`[data-${attribute}]`) !== null, name);
  const isClosed = (name) => page.evaluate((attribute) => document.querySelector(`[data-${attribute}] input`).getAttribute("aria-disabled") === "true", name);

  // The whole way with Tab alone: the skip link, the wordmark, eleven chapters, then the three controls.
  const before = [];
  for (let i = 0; i < 13; i += 1) {
    await page.keyboard.press("Tab");
    before.push((await headerState(page)).focus);
  }
  const reached = [];
  for (const [name, story] of [["stone-control", thresholds.stoneAutoStart], ["crank-control", thresholds.crankEnabled], ["landfall-control", thresholds.aboard[0]]]) {
    const state = await tabAndLand(page, story);
    await page.waitForFunction((attribute) => document.querySelector(`[data-${attribute}] input`).getAttribute("aria-disabled") !== "true", name, { timeout: 5_000 }).catch(() => undefined);
    reached.push({ name, story: state.story, top: state.top, ok: Math.abs(state.story - story) < 0.002 && (await inControl(name)) && !(await isClosed(name)) && state.top === 0 });
  }
  check(
    "tab alone reaches the header's links and all three controls where each answers",
    before.join() === ["#story", "#low-water", ...chapterIds.map((id) => `#${id}`)].join() && reached.every(({ ok }) => ok),
    `${before.join(", ")}; ${JSON.stringify(reached)}`,
  );
  await page.keyboard.press("Space");
  const answered = await waitForLandfall(page, 0, landfallLines.occulting, openAll);
  await tabAndLand(page, thresholds.crankEnabled, "Shift+Tab");
  await page.keyboard.press("PageUp");
  await waitForCrank(page, 10);
  const wound = await crankState(page);
  await tabAndLand(page, thresholds.stoneAutoStart, "Shift+Tab");
  await page.keyboard.press("PageDown");
  await waitForValue(page, 90, true);
  const lowered = await stoneState(page);
  check("tab every control works by keys where the page brought it, and back with Shift", answered.ok && wound.value === 10 && lowered.value === 90, `${answered.detail}, ${JSON.stringify(wound)}, ${JSON.stringify(lowered)}`);

  // From near by the page scrolls to the control instead of jumping.
  await scrollToStory(page, 2.45);
  const stop = await recordJump(page);
  await tabToControl(page);
  const near = await landed(page, thresholds.stoneAutoStart);
  const track = await stop();
  check("tab from near by the page scrolls to the control", track.fog === 0 && track.stories.length > 5 && Math.abs(near.story - thresholds.stoneAutoStart) < 0.002 && (await inControl("stone-control")), `${track.stories.length} positions, fog ${track.fog}, ${JSON.stringify(near)}`);

  // Once the story leaves its part the control lets the focus go, and the arrow keys scroll the page.
  await scrollToStory(page, 2.95);
  const leftStone = await headerState(page);
  await page.keyboard.press("ArrowDown");
  await page.waitForFunction((from) => Number(document.documentElement.dataset.story) > from + 0.005, leftStone.story, { timeout: 5_000 }).catch(() => undefined);
  const scrolled = await headerState(page);
  check("tab the focus is let go once the story leaves the control's part, and the arrow keys scroll", leftStone.focus === "" && scrolled.story > leftStone.story + 0.005, `${JSON.stringify(leftStone)}, ${scrolled.story}`);

  await scrollToStory(page, 8.2);
  await tabToControl(page);
  await page.keyboard.press("End");
  await page.waitForFunction(() => document.activeElement === document.body, undefined, { timeout: 5_000 }).catch(() => undefined);
  const full = await headerState(page);
  // Back on the full crank: it ignores its keys and lets go, so they scroll again; Tab goes on to the question.
  await tabToControl(page);
  const again = await inControl("crank-control");
  await page.keyboard.press("Home");
  const kept = await crankState(page);
  const ignored = await headerState(page);
  check("tab the crank lets the focus go once it is full, and full it ignores its keys", full.focus === "" && again && kept.value === 100 && kept.closed && ignored.focus === "" && Math.abs(ignored.story - 8.2) < 0.002, `${JSON.stringify(full)}, ${again}, ${JSON.stringify(kept)}, ${JSON.stringify(ignored)}`);

  // A question left behind: a click on an option chooses nothing, and Tab brings it back open.
  await scrollToStory(page, landfallTurn[1] + 0.01);
  await page.locator('[data-landfall-control] input[type="radio"]').first().dispatchEvent("click");
  const over = await waitForLandfall(page, null, "", shutAll);
  await tabToControl(page);
  await landed(page, thresholds.aboard[0]);
  const back = await waitForLandfall(page, null, "", openAll);
  check("tab a question left behind takes no click, and Tab brings the page back to it", over.ok && back.ok && back.state.focused >= 0, `${over.detail}, ${back.detail}`);
  await context.close();

  const { context: stillContext, page: still } = await open(browser, { reducedMotion: "reduce" });
  await scrollToStory(still, 0.6);
  await tabToControl(still);
  await still.waitForFunction((goal) => Math.abs(Number(document.documentElement.dataset.story) - goal) < 0.01, thresholds.stoneAutoStart, { timeout: 5_000 }).catch(() => undefined);
  const stillStone = await stoneState(still);
  const inView = await still.locator("[data-stone-control]").evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return top >= 0 && bottom <= window.innerHeight;
  });
  check("tab with reduced motion brings the control into view where it answers", !stillStone.closed && inView, `${JSON.stringify(stillStone)}, in view ${inView}`);
  await stillContext.close();
}

/** Waits until a page that has just been opened again has its pins and its place, and returns where it stands. */
async function reopened(page) {
  await page.waitForSelector('html[data-load~="fonts"][data-story-bounds]', { timeout: 60_000 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return pagePlace(page);
}

async function pagePlace(page) {
  return page.evaluate(() => {
    const { dataset } = document.documentElement;
    return {
      story: Number(dataset.story),
      y: window.scrollY,
      // Where the page really stands: ScrollSmoother moves the content by a transform; in flow the story itself scrolls.
      content: Math.round(-document.querySelector(dataset.motion === "full" ? "#smooth-content" : "main").getBoundingClientRect().top),
      max: document.documentElement.scrollHeight - window.innerHeight,
    };
  });
}

const samePlace = (a, b) => a.y === b.y && Math.abs(b.content - b.y) <= 1 && Math.abs(a.story - b.story) < 1e-4;

async function reloadChecks(browser) {
  const url = `http://localhost:${args.port}/`;

  const wide = async () => {
    const { context, page } = await open(browser);
    await scrollToStory(page, 6.5);
    const before = await pagePlace(page);
    await page.reload();
    const once = await reopened(page);
    await page.reload();
    const twice = await reopened(page);
    check("reload opens the page where it was left, twice in a row", samePlace(before, once) && samePlace(before, twice), JSON.stringify([before, once, twice]));
    await page.mouse.move(700, 450);
    await page.mouse.wheel(0, 300);
    await page.waitForFunction((y) => window.scrollY >= y + 299, twice.y, { timeout: 5_000 }).catch(() => undefined);
    const scrolled = await pagePlace(page);
    check("reload the page answers the first scroll after it", scrolled.y === twice.y + 300, JSON.stringify(scrolled));

    // At 8.76 the title is held and the label shows; at 8.95 the label gives way to the text and keeps its last words.
    const climaxes = [];
    for (const position of [8.76, 8.95]) {
      await scrollToStory(page, position);
      await waitForWeight(page, boldWeight);
      await page.reload();
      await page.waitForFunction(() => Number(document.documentElement.dataset.story) > 8.7, undefined, { timeout: 60_000 }).catch(() => undefined);
      const weights = await weightsOver(page, 3);
      if (position === 8.76) await waitForLabel(page, fullNotation);
      climaxes.push({ weights, ...(await lightState(page)), crank: (await crankState(page)).value });
    }
    check(
      "reload past the climax shows the title bold at once and the full notation",
      climaxes.every(({ weights, crank }) => weights.every((weight) => weight === boldWeight) && crank === 100) && climaxes[0].label === fullNotation && climaxes[0].labelShown,
      JSON.stringify(climaxes),
    );

    await scrollToStory(page, 10.92);
    const footer = await pagePlace(page);
    await page.reload();
    const footerAgain = await reopened(page);
    check("reload with the footer half in opens there", samePlace(footer, footerAgain), JSON.stringify([footer, footerAgain]));
    await context.close();
  };

  // On a slow device: no place between the start and the kept one is ever passed, also not in the moments after it.
  const slow = async () => {
    const { context, page } = await open(browser);
    await scrollToStory(page, 6.5);
    await page.addInitScript(() => {
      const track = { stories: [], frames: 0 };
      window.__opening = track;
      const step = () => {
        const { story } = document.documentElement.dataset;
        if (story !== undefined && story !== track.stories.at(-1)) track.stories.push(story);
        if (Number(story) > 0) track.frames += 1;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const session = await context.newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    const seen = [];
    for (let i = 0; i < 3; i += 1) {
      await page.reload();
      await page.waitForFunction(() => window.__opening?.frames >= 90, undefined, { timeout: 60_000 }).catch(() => undefined);
      seen.push(await page.evaluate(() => window.__opening.stories));
    }
    check("reload on a slow device never glides through the story", seen.every((stories) => stories.filter((story) => Number(story) !== 0).join() === "6.5000"), JSON.stringify(seen));
    await context.close();
  };

  const history = async () => {
    const { context, page } = await open(browser);
    await scrollToStory(page, 7.6);
    const left = await pagePlace(page);
    await page.goto("about:blank");
    await page.goBack({ waitUntil: "load" });
    const back = await reopened(page);
    await scrollToStory(page, 9.3);
    const later = await pagePlace(page);
    await page.goBack({ waitUntil: "load" });
    await page.goForward({ waitUntil: "load" });
    const forward = await reopened(page);
    check("reload back and forward open the page where it was left", samePlace(left, back) && samePlace(later, forward), JSON.stringify([left, back, later, forward]));

    await page.goto("about:blank");
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goBack({ waitUntil: "load" });
    const smaller = await reopened(page);
    check("reload in a window of another size opens at the same story position", Math.abs(smaller.story - later.story) < 0.001 && smaller.y !== later.y, JSON.stringify([later, smaller]));

    await page.goto("about:blank");
    await page.goto(url);
    const fresh = await reopened(page);
    await scrollToStory(page, 5.4);
    await page.goto("about:blank");
    await page.goto(`${url}#rooms`);
    const linked = await reopened(page);
    await scrollToStory(page, 6.2);
    const beyond = await pagePlace(page);
    await page.reload();
    const again = await reopened(page);
    check(
      "reload a fresh visit starts at the start or at its link's chapter, and the link does not hold a reload",
      fresh.y === 0 && linked.story >= 4 && linked.story < 4.002 && samePlace(beyond, again),
      JSON.stringify([fresh, linked, beyond, again]),
    );
    await context.close();
  };

  const variant = async (name, options) => {
    const { context, page } = await open(browser, options);
    const places = [];
    for (const position of [4.6, 10.4]) {
      await scrollToStory(page, position);
      const before = await pagePlace(page);
      await page.reload();
      places.push([before, await reopened(page)]);
    }
    // The page's very end: in flow the story ends half a screen height above it.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForFunction(() => window.scrollY > 0 && Math.abs(document.querySelector("#smooth-content").getBoundingClientRect().top + window.scrollY) < 0.5 && Number(document.documentElement.dataset.story) === 11, undefined, { polling: 50, timeout: 20_000 }).catch(() => undefined);
    const end = await pagePlace(page);
    await page.reload();
    places.push([end, await reopened(page)]);
    check(`reload ${name} opens the page where it was left, its end included`, places.every(([before, after]) => samePlace(before, after)) && places[2][0].y === places[2][0].max, JSON.stringify(places));
    await context.close();
  };

  await Promise.all([
    wide(),
    slow(),
    history(),
    variant("on a phone", { hasTouch: true, viewport: { width: 375, height: 812 } }),
    variant("with reduced motion", { reducedMotion: "reduce" }),
    variant("in a window under 560 px high", { viewport: { width: 900, height: 500 } }),
  ]);
}

const answerInWords = "The light on the right is Holdfast. It flashes three times every 15 seconds, and neither of the others does.";

async function nojsChecks(browser) {
  const screens = [["at the margin", 1440, 900], ["in the page", 375, 812], ["in the page", 768, 1024]];
  await Promise.all(screens.map(async ([place, width, height]) => {
    const at = `nojs at ${width} x ${height}`;
    const context = await browser.newContext({ viewport: { width, height }, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`http://localhost:${args.port}/`, { waitUntil: "load" });
    const got = await page.evaluate((answer) => {
      const shows = (element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && element.getBoundingClientRect().height > 0;
      const all = (selector) => Array.from(document.querySelectorAll(selector));
      const nav = document.querySelector("#chapters");
      return {
        levels: all("h1, h2, h3, h4, h5, h6").filter(shows).map((heading) => heading.tagName[1]).join(""),
        lost: all("main p, main dt, main dd, main legend, footer p").filter((line) => !shows(line)).map((line) => line.textContent),
        controls: all("button, input, select, textarea").filter(shows).length,
        answer: all("main p").some((line) => shows(line) && line.textContent === answer),
        links: all("#chapters a").filter(shows).map((link) => link.hash.slice(1)),
        targets: all('a[href^="#"]').filter((link) => !document.getElementById(link.hash.slice(1))).length,
        place: getComputedStyle(nav).position === "fixed" ? "at the margin" : "in the page",
        clear: nav.getBoundingClientRect().bottom <= document.querySelector("main").getBoundingClientRect().top,
        wide: document.documentElement.scrollWidth - innerWidth,
      };
    }, answerInWords);
    check(`${at} one h1, ten h2 and five h3 in order`, got.levels === "1222233333222222", got.levels);
    // What only a control or its answer says stays away with it.
    const expected = ["", "Last stone not yet lifted", "Clockwork run down"];
    check(`${at} every line and reading shows`, got.lost.every((line) => expected.includes(line)), JSON.stringify(got.lost));
    check(`${at} no control shows and Landfall gives its answer in words`, got.controls === 0 && got.answer, `${got.controls} controls, answer ${got.answer}`);
    check(
      `${at} the chapters' links stand ${place}`,
      got.place === place && got.links.join() === chapterIds.join() && got.targets === 0 && (place === "at the margin" || got.clear),
      JSON.stringify(got),
    );
    check(`${at} nothing is wider than the screen`, got.wide <= 0, `${got.wide}`);
    await page.locator('#chapters a[href="#night"]').click();
    const top = await page.locator("#night").evaluate((element) => element.getBoundingClientRect().top);
    check(`${at} a chapter's link leads there`, page.url().endsWith("#night") && Math.abs(top) < 1, `${page.url()}, ${top}`);
    await context.close();
  }));

  const { context, page } = await open(browser, { viewport: { width: 375, height: 812 } });
  const session = await context.newCDPSession(page);
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  await session.detach();
  const read = nodes.filter((node) => !node.ignored);
  const landmarks = read.map((node) => node.role?.value).filter((role) => ["banner", "main", "contentinfo"].includes(role));
  check("nojs with JavaScript header, main and footer are landmarks, in this order", landmarks.join() === "banner,main,contentinfo", landmarks.join());
  check("nojs with JavaScript the answer in words is kept from the page", !read.some((node) => node.name?.value === answerInWords));

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page
    .waitForFunction(() => {
      const footer = document.querySelector("footer").getBoundingClientRect();
      return Math.abs(footer.bottom - innerHeight) < 1 && getComputedStyle(document.querySelector("[data-light-label]")).opacity === "1";
    }, undefined, { polling: 50, timeout: 20_000 })
    .catch(() => undefined);
  const end = await page.evaluate(() => {
    const footer = document.querySelector("footer");
    const { top, bottom } = footer.getBoundingClientRect();
    return {
      top,
      bottom: bottom - innerHeight,
      text: Array.from(footer.querySelectorAll("p"), (line) => line.textContent),
      focusable: footer.querySelectorAll("a, button, input, [tabindex]").length,
      label: Number(getComputedStyle(document.querySelector("[data-light-label]")).opacity),
      room: document.querySelector("[data-light-label]").getBoundingClientRect().top - footer.querySelector("[data-text-column]").getBoundingClientRect().bottom,
      story: document.documentElement.dataset.story,
    };
  });
  check(
    "nojs with JavaScript the footer fills the last screen below the story's end",
    Math.abs(end.top) < 1 && Math.abs(end.bottom) < 1 && end.story === "11.0000" && end.text.join() === [site.name, site.storyLine, site.credit].join() && end.focusable === 0,
    JSON.stringify(end),
  );
  check("nojs with JavaScript the light label stands clear under the footer's text on a phone", end.label === 1 && end.room >= 16, `${end.label}, ${end.room} px`);
  await context.close();
}

const suites = { header: headerChecks, tab: tabChecks, reload: reloadChecks, texts: textsChecks, entrances: entrancesChecks, lines: linesChecks, stone: stoneChecks, crank: crankChecks, light: lightChecks, landfall: landfallChecks, holdfast: holdfastChecks, readings: readingsChecks, nojs: nojsChecks };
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
