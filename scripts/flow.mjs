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
//   smooth scroll no row of text jumps by a pixel, at a display scale of 125 % and at 100 %. Only the climb's lines change
//   their size as they come and go: from the depth and past the camera, and the other way round on scrolling back.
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
//   the crank's keys back and forth before full; the title grows from light toward regular with it; End winds it full and
//   the title takes its full weight over the flash's decay while the label shows the full notation; the keeper's full does the same; scrolling back above First
//   light resets both; with reduced motion the title changes at once.
//   flare: the wordmark's flare without the scene: steady until the climax, which it flashes with; then dimmed, flashing
//   three times 2.5 s apart in every 15 s; steady while Landfall's question is open, also after a wrong answer, and
//   flashing again after the right one; steady with reduced motion.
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
//   motion, in a window of another size (the same story position), past the climax with the title at its full weight and the notation
//   full at once, and it answers the first scroll; a fresh visit starts at the start or at its link's chapter.
//   load: the preloader, on a first visit played by scripts/lib/compiler.mjs: the page is covered from its first paint; the
//   lines come as far as the site has loaded, stand where they are while nothing arrives, their waves going on, and are
//   whole when the page opens; it neither scrolls by wheel and keys nor shows a text before that; then the cover goes, the
//   hero's text and last the header enter, and the first scroll moves the page. A load that stalls opens the page after
//   twelve seconds without anything new, and the scene that comes later is shown under the fog; the page opens at once
//   without WebGL and when the scene's code does not arrive, and by itself when no code does; a page reloaded by night and
//   one opened at a chapter's link are covered in that place's colour from the first frame and lift there with the text
//   standing; with reduced motion the lines stand still and give way at once.
//   cursor: the visitor's own cursor, over a live scene that is not drawn: the native one while the page loads, for touch,
//   without WebGL and after a lost context; then the system's dot over everything and the ring, which follows it without
//   passing it and rests on it; larger over what can be used, also when the page moves under a mouse that rests, but not
//   over a closed control; drawn in while pressed, through a drag too; its colour over sky, reef, sea, text, evening sky
//   and night; gone when the pointer leaves, a finger taps or a link is dragged away, and back at once where the pointer
//   comes in; one ring through a jump; over the phones' list; with reduced motion on the dot in every frame.
//   sound: nothing of it before the visitor's click; the button's name and state by mouse, keys and touch; the context
//   running while on, resting when off and while the tab is hidden; the stones, the ratchet and the climax heard as they
//   happen, but not on scrolling back, through a jump, nor afterwards when they happened with the sound off.
//   nojs: the page without JavaScript, wide and on a phone: one h1, ten h2, five h3 in order, every line and reading shown,
//   no control, Landfall's answer in words; the chapter links lead to their chapters, from the scale on the first screen or
//   from the list in the page above the story; the page goes from day into night with its chapters, every text at 4.5:1 on its
//   chapter's ground, which changes only in a band between two chapters, where neither text nor drawing stands; nothing wider than the screen. And with JavaScript: the landmarks, the footer
//   under the story's end with nothing in it that takes the focus, the light label clear under its text on a phone, and the
//   answer kept from the page.
//   drawing: the fallback drawings: each chapter's own stands with its text and no other, at rest, flying past and turning
//   back, Holdfast's behind the footer too; no text over one in a row of its own, and beside one the text on the left, the
//   climb's included; in ordinary flow and without JavaScript all stand, First light's lit without it; none while the page
//   loads or under the live scene; the chapter's after a lost context; in flow the page keeps its place in the story when
//   the scene goes or comes; Landfall's three lights in their rhythms, with reduced motion too, two flashes never within a
//   second, Holdfast's in step with the header's flare; First light's beams, lit lens and raised weight with the full
//   winding, by the crank and by the keeper, and gone above the chapter.
//   head: what a shared link and a browser's tab show: the title, the description and the site's name; the link's picture
//   and its words; the icons for a tab, for search results and for a phone's home screen; each picture as large as it says.
import { readdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { highWater } from "../lib/lighthouse/tide.ts";
import "./lib/alias.mjs";
import { closingStone, courses, solidTop } from "../lib/lighthouse/tower.ts";
import { slowCompiler, watchOpening } from "./lib/compiler.mjs";
import { decodePng } from "./lib/png.mjs";
import { ensureServer, openPage, root, scrollToStory, stopServer } from "./lib/server.mjs";

const { chapterIds, chapterPlacement, moments, screensBetween, textChapterAt, textSpan, thresholds } = await import("../lib/beats.ts");
const { chapterTitles, lightLabel, site } = await import("../lib/content.ts");
const { notation } = await import("../lib/light.ts");
const { hexToRgb, palette } = await import("../lib/palette.ts");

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
  await page.waitForSelector(openPage, { timeout: 60_000 });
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
const regularWeight = 450;
const litWeight = 500;
/** First light's title at a winding before full: evenly from light to regular. */
const weightAt = (wound) => lightWeight + ((regularWeight - lightWeight) * wound) / 100;
/** The browser rounds a weight it reports to quarters. */
const weightStep = 0.5;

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
    .waitForFunction((goal) => Math.abs(Number(getComputedStyle(document.getElementById("first-light-title")).fontWeight) - goal) < 0.25, weight, {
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
    if (position === 8.75) await waitForWeight(page, litWeight);
    stages.push(await lightState(page));
  }
  check(
    "light label builds up and the title grows with the keeper's winding",
    stages.every((state) => state.labelShown) &&
      stages.map((state) => state.label).join(" | ") === [unlitDeck, fixedLight, flashingLight, fullNotation].join(" | ") &&
      stages.slice(0, 3).every((state) => Math.abs(state.weight - weightAt(keeper(state.story))) < weightStep) &&
      stages[3].weight === litWeight,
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
  await waitForWeight(page, weightAt(40));
  const fixed = await lightState(page);
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("PageUp");
  await waitForCrank(page, 70);
  await waitForLabel(page, flashingLight);
  await waitForWeight(page, weightAt(70));
  const flashing = await lightState(page);
  for (let i = 0; i < 4; i += 1) await page.keyboard.press("PageDown");
  await waitForCrank(page, 30);
  await waitForLabel(page, unlitDeck);
  await waitForWeight(page, weightAt(30));
  const back = await lightState(page);
  check(
    "light label and title follow the crank back and forth before full",
    fixed.label === fixedLight && flashing.label === flashingLight && back.label === unlitDeck && [fixed, flashing, back].every((state) => state.labelShown) && [[fixed, 40], [flashing, 70], [back, 30]].every(([state, wound]) => Math.abs(state.weight - weightAt(wound)) < weightStep),
    `${JSON.stringify(fixed)}, ${JSON.stringify(flashing)}, ${JSON.stringify(back)}`,
  );

  // End: the climax. The title takes its full weight over the flash's decay, not at once, and the label shows the full notation.
  await page.keyboard.press("End");
  const during = await weightsOver(page, 30);
  await waitForWeight(page, litWeight);
  await waitForLabel(page, fullNotation);
  const full = await lightState(page);
  const between = during.filter((weight) => weight > regularWeight && weight < litWeight);
  check(
    "End plays the climax: the title takes its full weight over the flash's decay and the label shows the full notation",
    between.length > 0 && full.weight === litWeight && full.label === fullNotation && full.labelShown,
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
    await stillPage.keyboard.press("PageUp");
    await waitForCrank(stillPage, 10);
    const winding = await weightsOver(stillPage, 3);
    await stillPage.keyboard.press("End");
    const jumped = await weightsOver(stillPage, 3);
    await scrollToStory(stillPage, 7.9);
    const reset = await weightsOver(stillPage, 3);
    await scrollToStory(stillPage, 8.76);
    const keeper = await weightsOver(stillPage, 3);
    const keeperState = await lightState(stillPage);
    check(
      "climax with reduced motion changes the title at once and not before",
      before.weight === lightWeight &&
        winding.at(-1) === lightWeight &&
        jumped[2] === litWeight &&
        reset.at(-1) === lightWeight &&
        keeper.every((weight) => weight === litWeight) &&
        keeperState.label === fullNotation,
      `before ${JSON.stringify(before)}, wound a tenth ${winding.join(", ")}, End ${jumped.join(", ")}, reset ${reset.join(", ")}, keeper ${keeper.join(", ")} ${JSON.stringify(keeperState)}`,
    );
    await stillContext.close();
  }
}

/** The header flare's opacity over this many seconds, a sample a frame, and the moments at which it lit up. */
async function flareOver(page, seconds) {
  const samples = await page.evaluate(
    (length) =>
      new Promise((resolve) => {
        const flare = document.querySelector("[data-flare]");
        const start = performance.now();
        const taken = [];
        const step = () => {
          const time = (performance.now() - start) / 1000;
          taken.push([time, Number(getComputedStyle(flare).opacity)]);
          if (time >= length) resolve(taken);
          else requestAnimationFrame(step);
        };
        step();
      }),
    seconds,
  );
  const levels = samples.map(([, level]) => level);
  const flashes = samples.filter(([, level], i) => i > 0 && level - samples[i - 1][1] > 0.3).map(([time]) => time);
  return { lowest: Math.min(...levels), highest: Math.max(...levels), flashes, detail: `${Math.min(...levels)} to ${Math.max(...levels)}, flashes at ${flashes.map((time) => time.toFixed(2)).join(", ") || "none"}` };
}

async function flareRhythmChecks(browser) {
  const { context, page } = await open(browser);
  await scrollToStory(page, 8.2);
  const field = page.locator('[data-crank-control] input[type="range"]');
  await field.focus();
  for (let i = 0; i < 9; i += 1) await page.keyboard.press("PageUp");
  await waitForCrank(page, 90);
  const before = await flareOver(page, 1);
  check("flare steady before the climax", before.lowest === 1, before.detail);
  const watching = flareOver(page, 18.5);
  await page.keyboard.press("End");
  const after = await watching;
  const gaps = after.flashes.slice(1).map((time, i) => time - after.flashes[i]);
  check(
    "flare flashes with the climax, then three times 2.5 s apart and dark for 10 s",
    after.flashes.length === 4 && [2.5, 10, 2.5].every((gap, i) => Math.abs(gaps[i] - gap) < 0.15) && after.flashes[0] > 2.4 && after.flashes[0] < 3 && after.lowest < 0.4,
    after.detail,
  );
  await scrollToStory(page, 7.9);
  await page.waitForTimeout(1000);
  const reset = await flareOver(page, 1);
  check("flare steady again above First light", reset.lowest === 1, reset.detail);
  await context.close();
}

async function flareQuestionChecks(browser) {
  const { context, page } = await open(browser);
  await scrollToStory(page, 9.6);
  await page.waitForTimeout(1000);
  const options = page.locator('[data-landfall-control] input[type="radio"]');
  const asked = await flareOver(page, 2);
  await options.first().click({ force: true });
  const wrong = await flareOver(page, 2);
  check("flare steady while Landfall's question is open", asked.lowest === 1 && wrong.lowest === 1, `${asked.detail}; after a wrong answer ${wrong.detail}`);
  await options.last().click({ force: true });
  const right = await flareOver(page, 13);
  check("flare flashes again after the right answer", right.lowest < 0.4 && right.flashes.length >= 1, right.detail);
  await context.close();
}

async function flareStillChecks(browser) {
  const { context, page } = await open(browser, { reducedMotion: "reduce" });
  await scrollToStory(page, 8.2);
  await page.locator('[data-crank-control] input[type="range"]').focus();
  await page.keyboard.press("End");
  await waitForCrank(page, 100);
  const still = await flareOver(page, 3);
  check("flare steady with reduced motion", still.lowest === 1, still.detail);
  await context.close();
}

/** Side by side, since a rhythm of 15 s takes its time. */
async function flareChecks(browser) {
  await Promise.all([flareRhythmChecks(browser), flareQuestionChecks(browser), flareStillChecks(browser)]);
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
    .waitForFunction((goal) => getComputedStyle(document.querySelector('[data-moment="calm"] [data-text]')).opacity === goal, String(opacity), { polling: 50, timeout: 10_000 })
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

/** Waits until every text shows or hides as it should (or 10 s have passed) and returns those that do not, and any that stand over one another. */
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
    return [...wrong, ...over];
  };
  await page.waitForFunction(`(${astray})(${JSON.stringify(due)}).length === 0`, undefined, { polling: 50, timeout: 10_000 }).catch(() => undefined);
  return page.evaluate(astray, due);
}

/**
 * Scrolls the page through a list of stops, frame by frame, `seconds` from each to the next, and waits after the last
 * until the texts have come to rest. Records on every frame the texts that show with their opacity and how far each
 * has moved on screen since it showed first (of the climb's lines, which come from the depth, their column), and returns what no visitor may see: a text that moves, two that take
 * turns showing together, and a page at rest without one whole text.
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
        return { element, chapter: chapter.dataset.chapter, stage: chapter.querySelector("[data-stage]"), turn, top: null };
      });
      const faults = new Set();
      const moved = {};
      const story = () => document.documentElement.dataset.story;
      let frames = 0;
      const look = () => {
        frames += 1;
        const showing = texts.filter(({ element, stage }) => Number(getComputedStyle(element).opacity) * Number(getComputedStyle(stage).opacity) > 0);
        for (const text of showing) {
          const { top } = (text.element.dataset.text === "depth" ? text.element.closest("[data-text-column]") : text.element).getBoundingClientRect();
          text.top ??= top;
          const by = Math.abs(top - text.top);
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
      // At rest: the smooth scroll has arrived and every opacity has stood still for a while.
      let still = 0;
      let last = "";
      const since = performance.now();
      while (still < 15 && performance.now() - since < 8000) {
        await frame();
        const now = `${story()} ${look().map(({ element }) => getComputedStyle(element).opacity).join()}`;
        still = now === last ? still + 1 : 0;
        last = now;
      }
      const rest = look();
      if (rest.length === 0 || rest.some(({ element }) => getComputedStyle(element).opacity !== "1")) faults.add(`no whole text at rest at ${story()}`);
      if (rest.some(({ element }) => getComputedStyle(element).transform !== "none")) faults.add(`a text at rest is still transformed at ${story()}`);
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
  await page.waitForSelector(openPage, { timeout: 60_000 });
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

/** Goes to a story position and returns every size a text took on the way there while it showed, by its moment or its chapter. */
async function sizesOnTheWay(page, position) {
  await page.evaluate(() => {
    const sizes = {};
    window.__sizes = { on: true, sizes };
    const step = () => {
      for (const text of document.querySelectorAll("[data-text]")) {
        const { opacity, transform } = getComputedStyle(text);
        if (Number(opacity) === 0) continue;
        const name = text.closest("[data-moment]")?.dataset.moment ?? text.closest("section[data-chapter]").dataset.chapter;
        const size = new DOMMatrix(transform).a;
        const [least, most] = sizes[name] ?? [1, 1];
        sizes[name] = [Math.min(least, size), Math.max(most, size)];
      }
      if (window.__sizes.on) requestAnimationFrame(step);
    };
    step();
  });
  await scrollToStory(page, position);
  const astray = await textsAstray(page, textsDue(Number(await page.getAttribute("html", "data-story"))));
  const sizes = await page.evaluate(() => {
    window.__sizes.on = false;
    return window.__sizes.sizes;
  });
  return { sizes, astray };
}

async function depthChecks(browser) {
  const { context, page } = await open(browser);
  const small = ([least, most]) => least < 0.95 && most === 1;
  const large = ([least, most]) => least === 1 && most > 1.05;
  const same = ([least, most]) => least === 1 && most === 1;
  const steps = [
    ["the climb's title fades, its first line comes from the depth", 6.05, 6.18, { "climb-title": same, "climb-door": small }],
    ["a line passes the camera and the next one comes from the depth", 6.2, 6.29, { "climb-door": large, "climb-stair": small }],
    ["scrolling back a line recedes and the one before it comes back from the camera", 6.29, 6.2, { "climb-stair": small, "climb-door": large }],
    ["scrolling back to the climb's title only the line recedes", 6.2, 6.05, { "climb-door": small, "climb-title": same }],
    ["the last line passes the camera and Night fades in", 6.95, 7.05, { "climb-lens": large, night: same }],
    ["scrolling back Night fades and the last line comes back from the camera", 7.05, 6.95, { night: same, "climb-lens": large }],
    ["Night's line fades", 7.05, 7.4, { night: same, dark: same }],
    ["First light's texts fade", 7.7, 7.9, { night: same, dark: same, "first-light": same, winding: same }],
    ["Landfall's texts fade", 8.9, 9.05, { "first-light": same, rhythm: same, landfall: same, offing: same }],
  ];
  for (const [name, from, to, wanted] of steps) {
    await scrollToStory(page, from);
    await textsAstray(page, textsDue(from));
    const { sizes, astray } = await sizesOnTheWay(page, to);
    const ok = astray.length === 0 && Object.entries(wanted).every(([id, holds]) => sizes[id] && holds(sizes[id]));
    check(`texts ${name}`, ok, ok ? "" : `${JSON.stringify(sizes)}; ${astray.join("; ")}`);
  }
  await context.close();

  const { context: stillContext, page: still } = await open(browser, { reducedMotion: "reduce" });
  const { sizes } = await sizesOnTheWay(still, 6.3);
  check("texts with reduced motion none comes from the depth", Object.values(sizes).every(same), JSON.stringify(sizes));
  await stillContext.close();
}

async function textsChecks(browser) {
  await Promise.all([standingChecks(browser), depthChecks(browser)]);
}

async function standingChecks(browser) {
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
    // As over the live scene; beside its fallback drawing the climb's stands on the left (the suite drawing).
    await page.evaluate(() => (document.documentElement.dataset.scene = "ready"));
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
    "header names the skip link, the wordmark, the sound and the eleven chapters, and no hidden button",
    byRole("navigation").join() === "Chapters" && links.join(" | ") === ["Skip to the story", "Holdfast to the start", ...names].join(" | ") && byRole("button").join() === "Sound off",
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
  for (let i = 0; i < 7; i += 1) await page.keyboard.press("Tab");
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
    past.every((weight) => weight === litWeight) && state.focus === "landfall" && crank.value === 100 && crank.closed,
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
  await tab.waitForSelector(openPage, { timeout: 60_000 });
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

  // The whole way with Tab alone: the skip link, the wordmark, the sound button, eleven chapters, then the three controls.
  const before = [];
  for (let i = 0; i < 14; i += 1) {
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
    before.join() === ["#story", "#low-water", "button", ...chapterIds.map((id) => `#${id}`)].join() && reached.every(({ ok }) => ok),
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
  await page.waitForSelector(openPage, { timeout: 60_000 });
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
      await waitForWeight(page, litWeight);
      await page.reload();
      await page.waitForFunction(() => Number(document.documentElement.dataset.story) > 8.7, undefined, { timeout: 60_000 }).catch(() => undefined);
      const weights = await weightsOver(page, 3);
      if (position === 8.76) await waitForLabel(page, fullNotation);
      climaxes.push({ weights, ...(await lightState(page)), crank: (await crankState(page)).value });
    }
    check(
      "reload past the climax shows the title at its full weight at once and the full notation",
      climaxes.every(({ weights, crank }) => weights.every((weight) => weight === litWeight) && crank === 100) && climaxes[0].label === fullNotation && climaxes[0].labelShown,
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

/** Opens the page as a first visitor does, and records its opening. */
async function visit(browser, { compiler = { each: 0.08 }, viewport = { width: 1024, height: 640 }, reducedMotion = "no-preference", hash = "", block = null, before = null, hasTouch = false, isMobile = false } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion, hasTouch, isMobile });
  const page = await context.newPage();
  page.on("pageerror", (error) => console.error(`page error: ${error.message}`));
  if (compiler) await page.addInitScript(slowCompiler, compiler);
  await page.addInitScript(watchOpening);
  if (before) await page.addInitScript(before);
  if (block) await page.route(block, (route) => route.abort());
  await page.goto(`http://localhost:${args.port}/?tier=low${hash}`, { waitUntil: "commit" });
  return { context, page };
}

const reaches = (page, state, seconds = 50) => page.waitForSelector(`html[data-preloader="${state}"]`, { state: "attached", timeout: seconds * 1000 });
const openingOf = (page) => page.evaluate(() => window.__opening);

/** Waits until the lines, on their way, have stood where they are for so many milliseconds. */
const linesStand = (page, ms) =>
  page.waitForFunction((least) => {
    const share = Number(document.querySelector("[data-cover]")?.dataset.share ?? 0);
    const known = (window.__stands ??= { share, since: performance.now() });
    if (share !== known.share) Object.assign(known, { share, since: performance.now() });
    return share > 0.2 && performance.now() - known.since > least;
  }, ms);

/** The lines as the page has drawn them, to tell whether they move. */
const linesDrawn = (page) => page.evaluate(() => document.querySelector("[data-cover] canvas").toDataURL());

async function loadChecks(browserWithoutScene) {
  const browser = await chromium.launch();
  const first = async () => {
    const { context, page } = await visit(browser, { compiler: { each: 0.1, late: 14, gap: 4 } });
    await linesStand(page, 1500);
    const waiting = await linesDrawn(page);
    const over = await page.evaluate(() => document.elementFromPoint(120, 330)?.closest("[data-cover]") !== null);
    await page.mouse.move(500, 300);
    await page.mouse.wheel(0, 600);
    for (const key of ["End", " ", "PageDown"]) await page.keyboard.press(key);
    await page.waitForTimeout(400);
    const moved = (await linesDrawn(page)) !== waiting;
    const scrolled = await page.evaluate(() => window.scrollY);
    await reaches(page, "opening");
    await page.waitForFunction(() => window.scrollY === 0);
    await reaches(page, "released", 20);
    const seen = await openingOf(page);
    const held = seen.filter(({ state }) => state === "held");
    const opening = seen.filter(({ state }) => state === "opening");
    const shares = seen.map(({ share }) => share);
    const longest = Math.max(...held.slice(1).map((entry, i) => entry.at - held[i].at));
    check("load the page is covered from its first frame until it opens", seen[0].state === "held" && held.every(({ cover }) => cover === 1) && over, `${JSON.stringify(seen[0])}, the cover on top: ${over}`);
    check("load the lines only ever come nearer, and have come when the page opens", shares.every((share, i) => i === 0 || share >= shares[i - 1]) && opening[0].share >= 0.96 && held[0].share < 0.1, `${held[0].share} to ${opening[0].share}`);
    check("load nothing moves while nothing arrives", longest > 1.5 && !moved, `${longest.toFixed(1)} s, the drawing ${moved ? "moves" : "stands"}`);
    const lines = [...new Set(held.map(({ share }) => share))];
    check(
      "load the count gives the share of the lines that stand, and is gone when the page opens",
      held.every(({ share, loading }) => Math.abs(Number(loading.match(/^Loading (\d+)%$/)?.[1]) - share * 100) <= 1) && held[0].counting === 1 && held.at(-1).loading === "Loading 100%" && lines.length > 25 && opening.every(({ counting }) => counting === 0),
      `${lines.length} shares, ${held[0].loading} to ${held.at(-1).loading}`,
    );
    const landed = opening.findIndex(({ name }) => name === null);
    check(
      "load the name goes to its place in the hero and the flare to the header's, and both stay there",
      held.every(({ name }) => name > 20) && landed > 0 && opening[landed - 1].name <= 4 && opening.every(({ title }, i) => title === (i < landed ? 0 : 1)) && opening.slice(landed).every(({ name, flare }) => name === null && flare === 0),
      `from ${held[0].name} px away, there after ${landed < 0 ? "never" : (opening[landed].at - opening[0].at).toFixed(2)} s`,
    );
    check("load the page does not scroll by wheel or keys while it is held", scrolled === 0 && held.every(({ story }) => story === 0), `at ${scrolled}`);
    const starts = (name) => opening.find((entry) => entry[name] > 0)?.at ?? Infinity;
    const from = opening[0].at;
    const last = seen.at(-1);
    check(
      "load the scene opens out of the lines, then the hero's text enters, then the header",
      opening[0].scene === "ready" && opening[0].title === 0 && opening[0].header === 0 && starts("title") > from + 1 && starts("header") > starts("title") && last.title === 1 && last.header === 1 && last.cover === 0,
      `the text after ${(starts("title") - from).toFixed(2)} s, the header after ${(starts("header") - from).toFixed(2)} s, at the end ${JSON.stringify(last)}`,
    );
    await page.mouse.wheel(0, 300);
    await page.waitForFunction(() => window.scrollY === 300 && Number(document.documentElement.dataset.story) > 0.2, undefined, { timeout: 20_000 }).catch(() => undefined);
    check("load the open page answers the first scroll", (await page.evaluate(() => window.scrollY)) === 300);
    await context.close();
  };

  const stalled = async () => {
    const { context, page } = await visit(browser, { compiler: { each: 0.02, late: 14, gap: 24 } });
    await reaches(page, "released", 40);
    const seen = await openingOf(page);
    const lifted = seen.find(({ state }) => state === "lifting");
    const before = seen[seen.indexOf(lifted) - 1];
    check("load a load that stalls opens the page without the scene", lifted !== undefined && lifted.scene === "loading" && lifted.at - before.at > 17 && lifted.title === 1 && seen.at(-1).title === 1, JSON.stringify([before, lifted]));
    await page.waitForSelector('html[data-scene="ready"]', { state: "attached", timeout: 40_000 });
    await page.waitForFunction(() => window.__opening.at(-1).fog === 0 && window.__opening.at(-1).scene === "ready", undefined, { timeout: 20_000 }).catch(() => undefined);
    const later = (await openingOf(page)).slice(seen.length);
    const shown = later.find(({ scene }) => scene === "ready");
    check("load a scene that comes after that is shown under the fog", shown?.fog === 1 && later.at(-1).fog === 0, JSON.stringify(shown));
    await context.close();
  };

  const without = async () => {
    const plain = await visit(browserWithoutScene, { compiler: null });
    await reaches(plain.page, "released", 20);
    const failed = await openingOf(plain.page);
    await plain.context.close();
    const chunks = `${root}.next/static/chunks`;
    const sceneChunk = readdirSync(chunks).find((name) => name.endsWith(".js") && readFileSync(`${chunks}/${name}`, "utf8").includes("WebGLRenderer"));
    const cut = await visit(browser, { compiler: null, block: `**/${sceneChunk}` });
    await reaches(cut.page, "released", 20);
    const missing = await openingOf(cut.page);
    await cut.context.close();
    for (const [name, seen] of [["without WebGL", failed], ["when the scene's code does not arrive", missing]]) {
      const lifted = seen.find(({ state }) => state === "lifting");
      check(`load ${name} the page opens at once, its text standing`, lifted?.scene === "failed" && lifted.title === 1 && seen.at(-1).cover === 0 && seen.at(-1).at < 10, JSON.stringify(lifted));
    }
  };

  const heldUp = async () => {
    // The graphics driver gives the page no frame for longer than a stalled load takes, and nothing arrives meanwhile.
    const { context, page } = await visit(browser, { compiler: { each: 0.05, late: 14, gap: 24 }, before: () => {
      const native = window.requestAnimationFrame.bind(window);
      const from = performance.now() + 5000;
      window.requestAnimationFrame = (callback) => {
        const left = performance.now() < from ? 0 : from + 22_000 - performance.now();
        if (left <= 0) return native(callback);
        return window.setTimeout(() => native(callback), left);
      };
    } });
    await reaches(page, "released", 60);
    const seen = await openingOf(page);
    const longest = Math.max(...seen.slice(1).map(({ at }, i) => at - seen[i].at));
    check("load a page the driver holds up has not stalled: it opens out of its lines", longest > 20 && seen.some(({ state }) => state === "opening") && !seen.some(({ state }) => state === "lifting"), `held up for ${longest.toFixed(1)} s, ${[...new Set(seen.map(({ state }) => state))].join(", ")}`);
    await context.close();
  };

  const hidden = async () => {
    // A background tab draws no frames.
    const { context, page } = await visit(browser, { compiler: { each: 0.02 }, before: () => {
      window.requestAnimationFrame = () => 0;
    } });
    const asked = await page.waitForSelector('html[data-load~="shaders"]', { state: "attached", timeout: 20_000 }).then(() => true, () => false);
    check("load a page in a background tab loads there", asked);
    await context.close();
  };

  const codeless = async () => {
    const { context, page } = await visit(browser, { compiler: null, block: "**/*.js" });
    await reaches(page, "released", 20);
    const seen = await openingOf(page);
    const { at, title, cover } = seen.at(-1);
    check("load when no code arrives the page opens by itself", at > 11 && title === 1 && cover === 0, `after ${at.toFixed(1)} s`);
    await context.close();
  };

  const elsewhere = async () => {
    const { context, page } = await visit(browser);
    await page.waitForSelector('html[data-story-bounds][data-load~="place"]', { state: "attached" });
    await reaches(page, "released", 40);
    await scrollToStory(page, 7.6);
    await page.reload({ waitUntil: "commit" });
    await reaches(page, "released", 40);
    const night = await openingOf(page);
    await context.close();
    const link = await visit(browser, { hash: "#climb" });
    await reaches(link.page, "released", 40);
    const climb = await openingOf(link.page);
    await link.context.close();
    for (const [name, seen, story, colour] of [["a page reloaded by night", night, 7.6, "rgb(13, 34, 51)"], ["a page opened at a chapter's link", climb, 6, "rgb(116, 130, 141)"]]) {
      const held = seen.filter(({ state }) => state === "held");
      const lifted = seen.find(({ state }) => state === "lifting");
      check(
        `load ${name} is covered in its place's colour from the first frame and lifts there`,
        held.length > 0 && held.every(({ ground }) => ground === colour) && lifted !== undefined && Math.abs(lifted.story - story) < 0.002 && lifted.scene === "ready" && !seen.some(({ state }) => state === "opening") && (story === 6 || lifted.title === 0),
        `${[...new Set(held.map(({ ground }) => ground))].join(" then ")}, lifting at ${lifted?.story}`,
      );
    }
  };

  const still = async () => {
    const { context, page } = await visit(browser, { reducedMotion: "reduce", compiler: { each: 0.05, late: 20, gap: 3 } });
    await linesStand(page, 800);
    const before = await linesDrawn(page);
    await page.mouse.move(400, 400);
    await page.waitForTimeout(400);
    const same = (await linesDrawn(page)) === before;
    await reaches(page, "released", 40);
    const seen = await openingOf(page);
    const lifted = seen.find(({ state }) => state === "lifting");
    check("load with reduced motion the lines stand still and give way at once", same && lifted?.title === 1 && !seen.some(({ state }) => state === "opening") && seen.at(-1).at - lifted.at < 1, `still: ${same}, ${JSON.stringify(lifted)}`);
    await context.close();
  };

  try {
    // Two at a time: the scene is built on the processor here.
    await Promise.all([first().then(still), stalled().then(without), codeless().then(elsewhere).then(hidden), heldUp()]);
  } finally {
    await browser.close();
  }
}

const answerInWords = "The light on the right is Holdfast. It flashes three times every 15 seconds, and neither of the others does.";

/** What the visitor's cursor is now: the system's part, the ring's place on the screen, its radius and how much of it shows. */
const cursorState = (page) =>
  page.evaluate(() => {
    const ring = document.querySelector("[data-cursor-ring]");
    const rect = ring.getBoundingClientRect();
    const cursors = new Set(Array.from(document.querySelectorAll("body, header a, header button, label, [data-crank-control], [data-text]"), (element) => getComputedStyle(element).cursor.slice(0, 9)));
    return {
      own: document.documentElement.dataset.cursor ?? null,
      native: [...cursors].sort().join(),
      shows: getComputedStyle(ring).display === "none" ? 0 : Number(getComputedStyle(ring).opacity),
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      radius: Number(ring.querySelector("circle").getAttribute("r")),
      over: ring.matches(":popover-open"),
    };
  });

/** Waits until the ring rests on a point with a radius (or has gone, without one) and returns whether it did, with its state. */
async function ringRests(page, x, y, radius, own = null) {
  let state = null;
  for (let i = 0; i < 60; i += 1) {
    state = await cursorState(page);
    const there = radius === null ? state.shows === 0 : state.shows === 1 && Math.hypot(state.x - x, state.y - y) < 0.1 && Math.abs(state.radius - radius) < 0.06;
    if (there && (own === null || state.own === own)) return { ok: true, detail: JSON.stringify(state) };
    await page.waitForTimeout(50);
  }
  return { ok: false, detail: `wanted ${radius} at ${x}, ${y} ${own ?? ""}: ${JSON.stringify(state)}` };
}

/** The ring's places over the next frames, one entry a frame. */
const recordRing = (page, frames) =>
  page.evaluate((count) => {
    const ring = document.querySelector("[data-cursor-ring]");
    window.__ring = new Promise((done) => {
      const seen = [];
      const look = () => {
        const rect = ring.getBoundingClientRect();
        seen.push([Math.round((rect.left + rect.width / 2) * 10) / 10, Number(ring.style.opacity)]);
        if (seen.length < count) requestAnimationFrame(look);
        else done(seen);
      };
      requestAnimationFrame(look);
    });
  }, frames);

const plainRing = 14;
const largerRing = 14 * 1.35;
const pressedShare = 0.86;

async function cursorChecks(browserWithoutScene) {
  const browser = await chromium.launch();
  const middle = (box) => [box.x + box.width / 2, box.y + box.height / 2];
  const rests = async (name, page, x, y, radius, own) => {
    const { ok, detail } = await ringRests(page, x, y, radius, own);
    check(`cursor ${name}`, ok, ok ? "" : detail);
  };
  const opened = async (options = {}) => {
    const { context, page } = await visit(browser, { compiler: { each: 0.01 }, viewport: { width: 1440, height: 900 }, ...options });
    await reaches(page, "released");
    return { context, page };
  };

  const plain = async () => {
    const { context, page } = await visit(browser, { compiler: { each: 0.03 }, viewport: { width: 1440, height: 900 } });
    await reaches(page, "held");
    await page.mouse.move(700, 200);
    await page.waitForFunction(() => Number(document.querySelector("[data-cover]").dataset.share ?? 0) > 0.2);
    const loading = await cursorState(page);
    check("cursor the native one stays while the page loads", loading.own === null && loading.shows === 0 && loading.native.includes("pointer"), JSON.stringify(loading));
    await reaches(page, "released");
    await page.mouse.move(702, 202);
    await rests("over the live scene the ring rests on the dot, chart-ink over the sky", page, 702, 202, plainRing, "ink");
    const live = await cursorState(page);
    check("cursor the system draws the dot over everything", live.native === "image-set", live.native);

    await recordRing(page, 40);
    await page.mouse.move(1002, 202);
    const ride = (await page.evaluate(() => window.__ring)).map(([x]) => x);
    const between = new Set(ride.filter((x) => x > 702.5 && x < 1001.5));
    check("cursor the ring follows a little late and never passes the dot", between.size >= 2 && ride.every((x, i) => i === 0 || x >= ride[i - 1]) && ride.at(-1) === 1002, ride.join(" "));

    const link = middle(await page.locator('header a[href="#low-water"]').first().boundingBox());
    await page.mouse.move(...link);
    await rests("the ring is larger over a link", page, ...link, largerRing);
    await page.mouse.move(702, 202);
    await page.mouse.down();
    await rests("the ring draws in while pressed", page, 702, 202, plainRing * pressedShare);
    await page.mouse.up();
    await rests("the ring goes back when let go", page, 702, 202, plainRing);

    await page.mouse.move(702, -20);
    await rests("the ring goes when the pointer leaves the page", page, 0, 0, null);
    await recordRing(page, 12);
    await page.mouse.move(300, 700);
    const back = (await page.evaluate(() => window.__ring)).filter(([, opacity]) => opacity > 0);
    check("cursor the ring comes back where the pointer comes in", back.length > 0 && back.every(([x]) => x === 300), JSON.stringify(back));

    const chapter = page.locator('header a[href="#night"]');
    const night = middle(await chapter.boundingBox());
    await page.mouse.move(...night);
    await page.mouse.down();
    await page.mouse.move(night[0] - 60, night[1] + 40, { steps: 6 });
    await rests("the ring goes while the browser drags a link away", page, 0, 0, null);
    await page.mouse.up();
    await page.mouse.move(...night);
    await rests("the ring is back after it", page, ...night, largerRing);
    await page.mouse.click(...night);
    const place = await landed(page, 7);
    await page.mouse.move(900, 300);
    await rests("after a jump into the night one ring, in the lamp colour", page, 900, 300, plainRing, "lamp");
    check("cursor the jump arrived", Math.abs(place.story - 7) < 0.01, JSON.stringify(place));

    await page.evaluate(() => document.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
    await page.waitForSelector('html[data-scene="failed"]', { state: "attached", timeout: 10_000 });
    await rests("the ring goes with the scene's context", page, 0, 0, null);
    const lost = await cursorState(page);
    check("cursor the native one is back without the scene", lost.own === null && lost.native.includes("pointer"), JSON.stringify(lost));
    await context.close();
  };

  const colours = async () => {
    const { context, page } = await opened();
    // Story position, a point of the screen, the colour, and what stands there.
    for (const [position, x, y, own, what] of [
      [0.8, 900, 150, "ink", "over the morning sky"],
      [0.8, 900, 600, "lamp", "over the wet reef"],
      [0.8, 620, 760, "ink", "over the pale sea"],
      [0.8, 160, 470, "ink", "over the hero's text"],
      [3.5, 1200, 700, "lamp", "over the day sea"],
      [3.5, 160, 440, "lamp", "over a text on deeper water"],
      [5.45, 1100, 120, "ink", "over the bright evening sky"],
      [5.45, 300, 120, "lamp", "over that sky in the text's shade"],
      [10.8, 900, 200, "lamp", "over the last night"],
    ]) {
      await scrollToStory(page, position);
      await page.mouse.move(x, y);
      await rests(`${own === "ink" ? "chart-ink" : "lamp"} ${what}`, page, x, y, plainRing, own);
    }
    await context.close();
  };

  const controls = async () => {
    const { context, page } = await opened();
    await scrollToStory(page, 2.4);
    const box = page.locator("[data-stone-control]");
    const [x, y] = middle(await box.boundingBox());
    await page.mouse.move(x, y);
    await rests("a closed control does not make the ring larger", page, x, y, plainRing);
    await scrollToStory(page, 2.65);
    await rests("the ring grows when the control opens under a resting mouse", page, x, y, largerRing);
    await page.mouse.down();
    await page.mouse.move(x + 200, y - 10, { steps: 4 });
    await rests("a drag keeps the ring on the pointer, drawn in", page, x + 200, y - 10, largerRing * pressedShare);
    await page.mouse.up();
    await rests("and lets it go where it ends", page, x + 200, y - 10, plainRing);
    await context.close();
  };

  const list = async () => {
    const { context, page } = await opened({ viewport: { width: 800, height: 1000 } });
    const button = middle(await page.getByRole("button", { name: "Chapters" }).boundingBox());
    await page.mouse.move(...button);
    await page.mouse.click(...button);
    await page.mouse.move(300, 500);
    await ringRests(page, 300, 500, plainRing);
    const open = await cursorState(page);
    check("cursor the ring lies over the open list of chapters", open.over && open.shows === 1 && Math.hypot(open.x - 300, open.y - 500) < 0.1, JSON.stringify(open));
    await page.keyboard.press("Escape");
    // The ring leaves the top layer in the list's own event, a moment later.
    await page.waitForFunction(() => !document.querySelector(":popover-open"), undefined, { timeout: 5_000 }).catch(() => undefined);
    await ringRests(page, 300, 500, plainRing);
    const closed = await cursorState(page);
    check("cursor and stays when the list closes", !closed.over && closed.shows === 1 && Math.hypot(closed.x - 300, closed.y - 500) < 0.1, JSON.stringify(closed));
    await context.close();
  };

  const still = async () => {
    const { context, page } = await opened({ reducedMotion: "reduce" });
    await page.mouse.move(702, 202);
    await ringRests(page, 702, 202, plainRing);
    await recordRing(page, 20);
    await page.mouse.move(1002, 202);
    const ride = (await page.evaluate(() => window.__ring)).map(([x]) => x);
    check("cursor with reduced motion the ring is on the dot at once", ride.every((x) => x === 702 || x === 1002) && ride.at(-1) === 1002, ride.join(" "));
    await context.close();
  };

  const touch = async () => {
    const phone = await opened({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    await phone.page.touchscreen.tap(200, 300);
    const tapped = await cursorState(phone.page);
    check("cursor none of it on a touch screen", tapped.own === null && tapped.shows === 0, JSON.stringify(tapped));
    await phone.context.close();
    const both = await opened({ hasTouch: true });
    await both.page.mouse.move(702, 202);
    await ringRests(both.page, 702, 202, plainRing);
    await both.page.touchscreen.tap(400, 300);
    await rests("the ring goes when a finger takes over from the mouse", both.page, 0, 0, null);
    await both.context.close();
  };

  const without = async () => {
    const { context, page } = await open(browserWithoutScene);
    await page.mouse.move(702, 202);
    await page.waitForTimeout(300);
    const state = await cursorState(page);
    check("cursor the native one stays without WebGL", state.own === null && state.shows === 0 && state.native.includes("pointer"), JSON.stringify(state));
    await context.close();
  };

  try {
    await Promise.all([plain(), colours(), controls()]);
    await Promise.all([list(), still(), touch(), without()]);
  } finally {
    await browser.close();
  }
}

async function nojsChecks(browser) {
  const screens = [["on the first screen", 1440, 900], ["in the page", 375, 812], ["in the page", 768, 1024]];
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
        place: getComputedStyle(nav).position === "absolute" && nav.getBoundingClientRect().bottom <= innerHeight ? "on the first screen" : getComputedStyle(nav).position === "static" ? "in the page" : "elsewhere",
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
      got.place === place && got.links.join() === chapterIds.join() && got.targets === 0 && (place === "on the first screen" || got.clear),
      JSON.stringify(got),
    );
    check(`${at} nothing is wider than the screen`, got.wide <= 0, `${got.wide}`);
    const grounds = await page.evaluate(() => {
      const light = (colour) => {
        const [red, green, blue] = colour.match(/[\d.]+/g).map((channel) => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      };
      const parts = Array.from(document.querySelectorAll("section[data-chapter], footer"));
      const groundOf = (part) => getComputedStyle(part).backgroundColor;
      const texts = parts.flatMap((part) =>
        Array.from(part.querySelectorAll("h1, h2, h3, p, dt, dd, legend"), (text) => ({ text, box: text.getBoundingClientRect() }))
          .filter(({ text, box }) => text.checkVisibility() && box.height > 0)
          .map(({ text, box }) => {
            const [a, b] = [light(getComputedStyle(text).color), light(groundOf(part))];
            const passage = part.querySelector("[data-passage]")?.getBoundingClientRect();
            return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), inPassage: (passage?.height ?? 0) > 0 && box.bottom > passage.top };
          }),
      );
      return {
        levels: parts.map((part) => light(groundOf(part))),
        lowest: Math.min(...texts.map(({ ratio }) => ratio)),
        inPassage: texts.filter((text) => text.inPassage).length,
        drawnIn: parts.filter((part) => part.querySelector("[data-passage]")?.checkVisibility() && part.querySelector("[data-drawing]").getBoundingClientRect().bottom > part.querySelector("[data-passage]").getBoundingClientRect().top + 1).map((part) => part.id),
        // A passage stands wherever two neighbours' grounds differ, and only there.
        joined: parts.slice(0, -1).every((part, i) => (groundOf(part) !== groundOf(parts[i + 1])) === (part.querySelector("[data-passage]")?.checkVisibility() ?? false)),
      };
    });
    check(
      `${at} the page goes from day into night with its chapters, every text at 4.5:1 and neither text nor drawing where the colour changes`,
      grounds.levels.every((level, i) => i === 0 || level <= grounds.levels[i - 1]) && grounds.levels[0] > 0.6 && grounds.levels.at(-1) < 0.02 && grounds.lowest >= 4.5 && grounds.inPassage === 0 && grounds.drawnIn.length === 0 && grounds.joined,
      JSON.stringify({ ...grounds, levels: grounds.levels.map((level) => level.toFixed(2)).join(" ") }),
    );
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

/** A story position in each chapter at which its text stands, its drawing with it. */
const drawnPlaces = { "low-water": 0.5, foundation: 1.62, courses: 2.7, shaft: 3.6, rooms: 4.3, lantern: 5.6, climb: 6.4, night: 7.5, "first-light": 8.78, landfall: 9.6, holdfast: 10.8 };

/** The fallback drawings that show now, with their opacity, and what lies where it should not: a text over a drawing of its own row, or reaching the tower beside it. */
const drawingsNow = (page) =>
  page.evaluate((placements) => {
    const wide = innerWidth >= innerHeight;
    const shown = Array.from(document.querySelectorAll("[data-drawing]")).filter((drawing) => drawing.checkVisibility() && Number(getComputedStyle(drawing).opacity) > 0);
    return {
      shown: shown.map((drawing) => drawing.dataset.drawing),
      whole: shown.every((drawing) => getComputedStyle(drawing).opacity === "1"),
      astray: shown.flatMap((drawing) => {
        const id = drawing.dataset.drawing;
        const box = drawing.firstElementChild.getBoundingClientRect();
        const text = drawing.closest("section").querySelector("[data-text-column]").getBoundingClientRect();
        const row = !wide || ["bottom", "closing"].includes(placements[id]);
        if (box.width < 100 || box.height < 50) return [`${id} has no room, ${box.width} x ${box.height}`];
        if (row) return text.top >= box.bottom - 1 ? [] : [`${id}'s text at ${text.top} over the drawing to ${box.bottom}`];
        return text.right <= innerWidth / 2 ? [] : [`${id}'s text reaches ${text.right} of ${innerWidth}`];
      }),
    };
  }, chapterPlacement);

/** Opens a page whose live scene is ready and never drawn, and keeps every state of the page in which a drawing showed. */
async function visitLive(browser, options) {
  const { context, page } = await visit(browser, {
    compiler: { each: 0.04 },
    before: () => {
      window.__drawn = [];
      const look = () => {
        const { scene, preloader } = document.documentElement?.dataset ?? {};
        for (const drawing of document.querySelectorAll("[data-drawing]")) if (drawing.checkVisibility()) window.__drawn.push(`${drawing.dataset.drawing} while ${preloader}, scene ${scene}`);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    },
    ...options,
  });
  await reaches(page, "released");
  return { context, page };
}

const loseContext = async (page) => {
  await page.evaluate(() => document.querySelector("canvas[data-engine]").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await page.waitForSelector('html[data-scene="failed"]', { state: "attached", timeout: 30_000 });
};

/** What First light's drawing shows: 0 to 1 the lit lens, the beams and the weight under the deck, and the weight at the tube's foot. */
const lampDrawn = (page) =>
  page.evaluate(() => {
    const of = (kind) => Array.from(document.querySelectorAll(`[data-drawing="first-light"] [data-lamp="${kind}"]`));
    return {
      within: of("within").map((part) => Number(part.style.getPropertyValue("--lit"))),
      lit: of("lit").map((part) => Number(getComputedStyle(part).opacity)),
      dark: of("dark").map((part) => Number(getComputedStyle(part).opacity)),
    };
  });

/** Waits until the drawn lamp is out (0) or lit (1), or 10 s have passed, and says whether it is. */
async function lampRests(page, level) {
  let state = null;
  for (let i = 0; i < 200; i += 1) {
    state = await lampDrawn(page);
    const { within, lit, dark } = state;
    if (within.length === 1 && lit.length === 2 && dark.length === 1 && [...within, ...lit].every((value) => value === level) && dark[0] === 1 - level) return { ok: true, detail: "" };
    await page.waitForTimeout(50);
  }
  return { ok: false, detail: JSON.stringify(state) };
}

/** The moments over so many seconds at which each of Landfall's drawn lights, and the header's flare, lit up and went dark. */
const lightsOver = (page, seconds) =>
  page.evaluate(
    (length) =>
      new Promise((resolve) => {
        const lights = [0, 1, 2].map((k) => Array.from(document.querySelectorAll(`[data-drawing="landfall"] [data-sea-light="${k}"]`)).filter((part) => getComputedStyle(part).display !== "none"));
        const watched = [...lights, [document.querySelector("[data-flare]")]].map((parts) => ({ parts, level: null, on: [], off: [], apart: false }));
        const start = performance.now();
        const step = () => {
          const time = (performance.now() - start) / 1000;
          for (const entry of watched) {
            const levels = entry.parts.map((part) => Number(getComputedStyle(part).opacity));
            if (levels.some((level) => level !== levels[0])) entry.apart = true;
            const level = levels[0];
            if (entry.level !== null && entry.level <= 0.5 && level > 0.5) entry.on.push(time);
            if (entry.level !== null && entry.level > 0.5 && level <= 0.5) entry.off.push(time);
            entry.level = level;
          }
          if (time < length) requestAnimationFrame(step);
          else resolve(watched.map(({ parts, on, off, apart }) => ({ parts: parts.length, on, off, apart })));
        };
        step();
      }),
    seconds,
  );

const gapsOf = (times) => times.slice(1).map((time, i) => time - times[i]);
const seconds = (times) => times.map((time) => time.toFixed(2)).join(", ");

async function drawingChecks(browserWithoutScene) {
  const standing = async (name, options) => {
    const { context, page } = await open(browserWithoutScene, options);
    const { height } = options.viewport;
    const wrong = [];
    const astray = [];
    for (const [id, position] of Object.entries(drawnPlaces)) {
      await scrollToStory(page, position);
      await page.waitForFunction((goal) => getComputedStyle(document.querySelector(`[data-drawing="${goal}"]`)).opacity === "1", id, { polling: 50, timeout: 10_000 }).catch(() => undefined);
      const now = await drawingsNow(page);
      if (now.shown.join() !== id || !now.whole) wrong.push(`${now.shown.join(" and ") || "none"} at ${position}`);
      astray.push(...now.astray);
    }
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(1800);
    const end = await drawingsNow(page);
    if (end.shown.join() !== "holdfast") wrong.push(`${end.shown.join(" and ") || "none"} behind the footer`);
    check(`drawing each chapter shows its own and no other ${name}`, wrong.length === 0, wrong.join("; "));
    check(`drawing no text stands over one ${name}`, astray.length === 0, astray.join("; "));

    const stops = [0, 10.9, 0, 5, 4.7, 5.1, 4.8, 9.3].map((position) => Math.round(screensBetween(0, position) * height));
    const ride = await page.evaluate(async (offsets) => {
      const drawings = Array.from(document.querySelectorAll("[data-drawing]"));
      const faults = new Set();
      const look = () => {
        const shown = drawings.filter((drawing) => drawing.checkVisibility() && Number(getComputedStyle(drawing).opacity) > 0).map((drawing) => drawing.dataset.drawing);
        if (shown.length > 1) faults.add(`${shown.join(" with ")} at ${document.documentElement.dataset.story}`);
      };
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      for (let i = 1; i < offsets.length; i += 1) {
        const started = performance.now();
        for (let share = 0; share < 1; ) {
          share = Math.min((performance.now() - started) / 1000, 1);
          window.scrollTo(0, offsets[i - 1] + (offsets[i] - offsets[i - 1]) * share);
          await frame();
          look();
        }
      }
      for (const since = performance.now(); performance.now() - since < 2500; look()) await frame();
      return [...faults];
    }, stops);
    const rest = await drawingsNow(page);
    check(`drawing never two at once, flying past and turning back ${name}`, ride.length === 0 && rest.shown.join() === "landfall" && rest.whole, [...ride, `at rest ${rest.shown.join(" and ")}`].join("; "));
    await context.close();
  };

  const inFlow = async (name, { javaScriptEnabled = true, ...options }) => {
    const context = await browserWithoutScene.newContext({ javaScriptEnabled, ...options });
    const page = await context.newPage();
    await page.goto(`http://localhost:${args.port}/`, { waitUntil: "load" });
    if (javaScriptEnabled) await page.waitForSelector(openPage, { timeout: 60_000 });
    const { shown, whole, astray } = await drawingsNow(page);
    check(`drawing every chapter's stands with its text ${name}`, shown.join() === chapterIds.join() && whole && astray.length === 0, [shown.join(), ...astray].join("; "));
    const lamp = await lampDrawn(page);
    if (!javaScriptEnabled) check(`drawing First light's is lit ${name}`, lamp.lit.every((level) => level === 1) && lamp.within[0] === 1 && lamp.dark[0] === 0, JSON.stringify(lamp));
    await context.close();
  };

  // The live scene's comings and goings, on a browser with WebGL whose programs are never drawn with.
  const live = async () => {
    const browser = await chromium.launch();
    const pinned = async () => {
      const { context, page } = await visitLive(browser);
      await scrollToStory(page, 8.6);
      const seen = await page.evaluate(() => [...new Set(window.__drawn)]);
      check("drawing none shows while the page loads, as it opens or under the live scene", seen.length === 0, seen.join("; "));
      await loseContext(page);
      await page.waitForTimeout(600);
      const { shown, whole } = await drawingsNow(page);
      const lamp = await lampRests(page, 0);
      check("drawing the chapter's takes the scene's place after a lost context, its lamp as the clockwork stands", shown.join() === "first-light" && whole && lamp.ok, `${shown.join()} ${lamp.detail}`);
      await context.close();
    };
    const flow = async () => {
      const { context, page } = await visitLive(browser, { reducedMotion: "reduce", viewport: { width: 375, height: 812 }, hasTouch: true });
      await scrollToStory(page, 7.5);
      const before = await pagePlace(page);
      await loseContext(page);
      await page.waitForTimeout(600);
      const after = await pagePlace(page);
      const { shown } = await drawingsNow(page);
      check("drawing in flow a context lost keeps the place in the story", shown.length === chapterIds.length && after.y > before.y && Math.abs(after.story - before.story) < 0.003, JSON.stringify([before, after]));
      // As a scene that comes late is shown. The page is laid out at once, so the browser moves the scroll itself to hold
      // what is on screen, and says so before the page has measured itself anew.
      await page.evaluate(() => {
        document.documentElement.dataset.scene = "ready";
        return document.body.offsetHeight;
      });
      await page.waitForTimeout(600);
      const back = await pagePlace(page);
      check("drawing in flow a scene that comes keeps the place in the story", (await drawingsNow(page)).shown.length === 0 && back.y < after.y && Math.abs(back.story - before.story) < 0.003, JSON.stringify([after, back]));
      await context.close();
    };
    try {
      await Promise.all([pinned(), flow()]);
    } finally {
      await browser.close();
    }
  };

  const flashes = async (name, options) => {
    const { context, page } = await open(browserWithoutScene, options);
    await scrollToStory(page, 9.6);
    const [occulting, group, holdfast] = await lightsOver(page, 32);
    const whole = [occulting, group, holdfast].every(({ parts, apart }) => parts === 2 && !apart);
    const near = (gap, goal) => Math.abs(gap - goal) < 0.15;
    const dark = occulting.off.flatMap((off) => occulting.on.filter((on) => on > off).slice(0, 1).map((on) => on - off));
    check(`drawing Landfall's light on the left is dark 2 s in every 8 ${name}`, whole && dark.length >= 3 && dark.every((length) => near(length, 2)) && gapsOf(occulting.on).every((gap) => near(gap, 8)), `dark ${seconds(dark)}, on at ${seconds(occulting.on)}`);
    const rhythm = (light, period, flashesAGroup) => {
      const long = period - 2.5 * (flashesAGroup - 1);
      const gaps = gapsOf(light.on);
      // Whole groups, between two long gaps: as many short ones as flashes but one.
      const longs = gaps.flatMap((gap, i) => (near(gap, long) ? [i] : []));
      return gaps.every((gap) => near(gap, 2.5) || near(gap, long)) && longs.length >= 2 && longs.slice(1).every((at, i) => at - longs[i] === flashesAGroup);
    };
    check(`drawing the one in the middle flashes twice every 10 s ${name}`, rhythm(group, 10, 2), seconds(group.on));
    check(`drawing the one on the right flashes three times every 15 s ${name}`, rhythm(holdfast, 15, 3), seconds(holdfast.on));
    const close = group.on.filter((time) => holdfast.on.some((other) => Math.abs(other - time) < 1));
    check(`drawing the two flash at least a second apart ${name}`, close.length === 0, seconds(close));
    await context.close();
  };

  const inStep = async () => {
    const { context, page } = await open(browserWithoutScene);
    await scrollToStory(page, 9.6);
    // The first flash of a group: the next two follow before the ship takes the page away.
    await page.waitForFunction(
      () => {
        const lit = Number(getComputedStyle(document.querySelector('[data-drawing="landfall"] [data-sea-light="2"]')).opacity) > 0.5;
        const now = performance.now();
        const first = lit && now - (window.__flash ?? now) > 5000;
        if (lit || window.__flash === undefined) window.__flash = now;
        return first;
      },
      undefined,
      { polling: "raf", timeout: 40_000 },
    );
    await page.locator('[data-landfall-control] input[type="radio"]').last().click({ force: true });
    const [, , holdfast, flare] = await lightsOver(page, 4);
    // A flash starts at the beam's edge, the flare at its axis, a tenth of a second later, as with the live scene.
    check("drawing after the right answer the header's flare flashes with Holdfast's light", holdfast.on.length >= 1 && holdfast.on.every((time) => flare.on.some((other) => Math.abs(other - time) < 0.2)), `light ${seconds(holdfast.on)}, flare ${seconds(flare.on)}`);
    await context.close();
  };

  const lamp = async (name, options) => {
    const { context, page } = await open(browserWithoutScene, options);
    await scrollToStory(page, 8.2);
    const dark = await lampRests(page, 0);
    const field = page.locator('[data-crank-control] input[type="range"]');
    await field.focus();
    for (let i = 0; i < 9; i += 1) await page.keyboard.press("PageUp");
    await waitForCrank(page, 90);
    const nearly = await lampRests(page, 0);
    await page.keyboard.press("End");
    const wound = await lampRests(page, 1);
    await scrollToStory(page, 7.9);
    const back = await lampRests(page, 0);
    await scrollToStory(page, 8.78);
    const keeper = await lampRests(page, 1);
    await scrollToStory(page, 7.9);
    const again = await lampRests(page, 0);
    const all = { dark, nearly, wound, back, keeper, again };
    check(`drawing First light's beams come on with the full winding and go above the chapter ${name}`, Object.values(all).every(({ ok }) => ok), JSON.stringify(all));
    await context.close();
  };

  const still = { reducedMotion: "reduce", viewport: { width: 1440, height: 900 } };
  await Promise.all([
    flashes("in full motion", {}),
    flashes("with reduced motion", { ...still, viewport: { width: 375, height: 812 }, hasTouch: true }),
    standing("on a wide screen", { viewport: { width: 1440, height: 900 } }),
    standing("on a nearly square one", { viewport: { width: 820, height: 800 } }),
    standing("on a phone", { viewport: { width: 375, height: 812 }, hasTouch: true }),
    (async () => {
      await lamp("in full motion", {});
      await lamp("with reduced motion", still);
      await inFlow("with reduced motion", still);
      await inFlow("with reduced motion on a phone", { ...still, viewport: { width: 375, height: 812 } });
      await inFlow("on a low screen", { viewport: { width: 900, height: 500 } });
      await inFlow("without JavaScript", { viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
      await inFlow("without JavaScript on a phone", { viewport: { width: 375, height: 812 }, javaScriptEnabled: false });
    })(),
    inStep().then(live),
  ]);
}

/** In the page before its own code: keeps every AudioContext, measures what it plays, and counts the one-shot sounds. */
function listen() {
  window.__sound = { contexts: [], shots: [], hidden: false, meter: null };
  Object.defineProperty(document, "hidden", { get: () => window.__sound.hidden });
  const Native = window.AudioContext;
  window.AudioContext = class extends Native {
    constructor(...options) {
      super(...options);
      window.__sound.contexts.push(this);
    }
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode) {
      const meter = this.context.createAnalyser();
      meter.fftSize = 8192;
      connect.call(this, meter);
      window.__sound.meter = meter;
    }
    return connect.call(this, to, ...rest);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...when) {
    if (!this.loop) window.__sound.shots.push(this.buffer.duration);
    return start.apply(this, when);
  };
}

async function soundChecks(browser) {
  const opened = async (options) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
    await context.addInitScript(listen);
    const page = await context.newPage();
    page.on("pageerror", (error) => console.error(`page error: ${error.message}`));
    await page.goto(`http://localhost:${args.port}/?tier=minimal`, { waitUntil: "load" });
    await page.waitForSelector(openPage, { timeout: 60_000 });
    return { context, page, button: page.locator("[data-sound]") };
  };
  const stateOf = (page) =>
    page.evaluate(() => {
      const { contexts, shots, meter } = window.__sound;
      const values = new Float32Array(meter?.fftSize ?? 1);
      if (contexts[0]?.state === "running") meter?.getFloatTimeDomainData(values);
      return { contexts: contexts.map(({ state }) => state).join(), pressed: document.querySelector("[data-sound]").ariaPressed, shots: shots.length, peak: Math.max(...values.map(Math.abs)) };
    });
  const rests = (page, state) => page.waitForFunction((goal) => window.__sound.contexts[0]?.state === goal, state, { timeout: 15_000 }).catch(() => undefined);
  /** Waits until something is heard that was made after this call, or 15 s have passed. */
  const heard = async (page) => {
    const since = await page.evaluate(() => window.__sound.contexts[0]?.currentTime ?? 0);
    await page
      .waitForFunction((from) => {
        const { contexts, meter } = window.__sound;
        if (contexts[0]?.state !== "running" || !meter || contexts[0].currentTime < from + 0.4) return false;
        const values = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(values);
        return Math.max(...values.map(Math.abs)) > 0.005;
      }, since, { polling: 50, timeout: 15_000 })
      .catch(() => undefined);
  };
  const named = (page, name) => page.getByRole("button", { name, exact: true }).count();
  /** The one-shot sounds started while `act` runs and until a moment after it: a second's worth of the engine's own time. */
  const during = async (page, act) => {
    const before = await page.evaluate(() => window.__sound.shots.length);
    await act();
    await page.evaluate(() => {
      window.__until = window.__sound.contexts[0].currentTime + 0.4;
    });
    await page.waitForFunction(() => window.__sound.contexts[0].currentTime > window.__until, undefined, { timeout: 15_000 });
    return page.evaluate((from) => window.__sound.shots.slice(from), before);
  };

  {
    const { context, page, button } = await opened();
    await scrollToStory(page, 0.5);
    const silent = await stateOf(page);
    check("sound there is none before the click, and the button says so", silent.contexts === "" && silent.shots === 0 && silent.pressed === "false" && (await named(page, "Sound off")) === 1, JSON.stringify(silent));
    const width = (await button.boundingBox()).width;
    await button.click();
    await heard(page);
    const on = await stateOf(page);
    check("sound a click starts it", on.contexts === "running" && on.pressed === "true" && on.peak > 0.005 && (await named(page, "Sound on")) === 1 && (await button.boundingBox()).width === width, JSON.stringify(on));

    await page.evaluate(() => {
      window.__sound.hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await rests(page, "suspended");
    const hidden = await stateOf(page);
    await page.evaluate(() => {
      window.__sound.hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await heard(page);
    const back = await stateOf(page);
    check("sound it rests while the tab is hidden and comes back with it", hidden.contexts === "suspended" && back.contexts === "running" && back.peak > 0.005, `${JSON.stringify(hidden)}, ${JSON.stringify(back)}`);

    await scrollToStory(page, 2.1);
    const laid = await during(page, () => scrollToStory(page, 2.4));
    const taken = await during(page, () => scrollToStory(page, 2.1));
    check("sound the stones knock as they are laid, and not on scrolling back", laid.length > 5 && taken.length === 0, `${laid.length} and ${taken.length}`);
    const jumped = await during(page, async () => {
      await page.locator('header nav a[href="#first-light"]').click();
      await landed(page, 8);
    });
    await scrollToStory(page, 8.2);
    const wound = await during(page, async () => {
      await tabToControl(page);
      for (let i = 0; i < 5; i += 1) await page.keyboard.press("ArrowRight");
    });
    check("sound the ratchet ticks with the crank, and a jump is silent", jumped.length === 0 && wound.length >= 3, `${jumped.length} on the jump, ${wound.length} ticks`);
    const climax = await during(page, () => page.keyboard.press("End"));
    const long = climax.filter((seconds) => seconds > 3);
    check("sound the climax sounds once", long.length === 1, climax.map((seconds) => seconds.toFixed(2)).join(", "));

    await button.click();
    await rests(page, "suspended");
    const off = await stateOf(page);
    check("sound a second click ends it and lets the context rest", off.contexts === "suspended" && off.pressed === "false" && (await named(page, "Sound off")) === 1, JSON.stringify(off));
    await page.locator('header nav a[href="#courses"]').click();
    await landed(page, 2);
    await scrollToStory(page, 2.95);
    await button.focus();
    await page.keyboard.press("Space");
    await heard(page);
    const late = await during(page, () => Promise.resolve());
    const again = await stateOf(page);
    check("sound the keys start it again, without what happened meanwhile", again.contexts === "running" && again.pressed === "true" && late.length === 0 && again.shots === off.shots, `${JSON.stringify(again)}, before ${off.shots}`);
    await page.reload();
    await page.waitForSelector(openPage, { timeout: 60_000 });
    const anew = await stateOf(page);
    check("sound a new visit starts without it", anew.contexts === "" && anew.pressed === "false", JSON.stringify(anew));
    await context.close();
  }
  {
    const { context, page, button } = await opened({ hasTouch: true, viewport: { width: 375, height: 812 } });
    await button.tap();
    await heard(page);
    const on = await stateOf(page);
    await scrollToStory(page, 9.6);
    const horn = await during(page, () => page.getByRole("radio").nth(2).tap());
    await button.tap();
    await rests(page, "suspended");
    const off = await stateOf(page);
    check("sound a tap on a phone turns it on and off, and the ship answers the right light", on.contexts === "running" && horn.some((seconds) => seconds > 1.5) && off.contexts === "suspended", `${JSON.stringify(on)}, ${horn.map((s) => s.toFixed(2)).join(", ")}, ${JSON.stringify(off)}`);
    await context.close();
  }
}

/** The head's tags and the pictures behind them, which are drawn while the site is built (app/opengraph-image.tsx, icon.tsx, apple-icon.tsx). */
async function headChecks(browser) {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`http://localhost:${args.port}/`);
  const { title, meta, icons } = await page.evaluate(() => ({
    title: document.title,
    meta: Object.fromEntries(Array.from(document.head.querySelectorAll("meta[name], meta[property]"), (tag) => [tag.getAttribute("property") ?? tag.name, tag.content])),
    icons: Array.from(document.head.querySelectorAll('link[rel$="icon"]'), ({ rel, sizes, href }) => ({ rel, sizes: sizes.value, href })),
  }));
  await context.close();
  const shared = (prefix) => meta[`${prefix}:title`] === site.title && meta[`${prefix}:description`] === site.description;
  check("head the title, the description and the site's name", title === site.title && meta.description === site.description && shared("og") && shared("twitter") && meta["og:site_name"] === site.name, title);

  // The address is the site's own, which a local build does not know: only its path is this server's.
  const drawn = async (href) => {
    const { pathname, search } = new URL(href);
    const answer = await fetch(`http://localhost:${args.port}${pathname}${search}`);
    if (!answer.ok || answer.headers.get("content-type") !== "image/png") throw new Error(`${pathname} answers ${answer.status}, ${answer.headers.get("content-type")}`);
    return decodePng(Buffer.from(await answer.arrayBuffer()));
  };
  const coloured = (image, x, y, name) => image.at(x, y).every((channel, i) => Math.abs(channel - 255 * hexToRgb(palette[name])[i]) <= 1);
  const link = await drawn(meta["og:image"]);
  const size = `${link.width}x${link.height}`;
  check("head a shared link shows its picture, large, on the day page's colour", size === "1200x630" && size === `${meta["og:image:width"]}x${meta["og:image:height"]}` && coloured(link, 4, 4, "seaFog") && meta["twitter:card"] === "summary_large_image" && meta["twitter:image"] === meta["og:image"], size);
  check("head the picture's words name the site and give its light", meta["og:image:alt"]?.startsWith(site.name) && meta["og:image:alt"].includes(lightLabel.full(notation)), meta["og:image:alt"]);
  const marks = await Promise.all(icons.map(async ({ rel, sizes, href }) => ({ rel, sizes, image: await drawn(href) })));
  check(
    "head the icons, the accent on deep water, for a tab, search results and a phone's home screen",
    marks.map(({ rel, sizes }) => `${rel} ${sizes}`).join() === "icon 32x32,icon 192x192,apple-touch-icon 180x180" &&
      marks.every(({ sizes, image }) => sizes === `${image.width}x${image.height}` && coloured(image, 0, 0, "nightWater") && coloured(image, image.width / 2, image.height / 2, "light")),
    marks.map(({ rel, image }) => `${rel} ${image.width}x${image.height}`).join(),
  );
}

const suites = { head: headChecks, load: loadChecks, header: headerChecks, tab: tabChecks, reload: reloadChecks, texts: textsChecks, lines: linesChecks, stone: stoneChecks, crank: crankChecks, light: lightChecks, flare: flareChecks, landfall: landfallChecks, holdfast: holdfastChecks, readings: readingsChecks, cursor: cursorChecks, sound: soundChecks, nojs: nojsChecks, drawing: drawingChecks };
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
