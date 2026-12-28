// Shared by the Playwright scripts: the built site's server and the story-to-scroll mapping.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../..", import.meta.url));

async function answers(url) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

/**
 * Starts `next start` on the port (run `npm run build` first) and returns the process, or null when `reuse` is set and
 * a server already answers there; a server that answers without `reuse` is refused, since it may serve an old build. `cwd` is the checkout it serves.
 */
export async function ensureServer(port, reuse, cwd = root) {
  const url = `http://localhost:${port}/`;
  if (await answers(url)) {
    if (reuse) return null;
    throw new Error(`port ${port} is taken: stop that server (it may serve an old build) or pass --reuse`);
  }
  const server = spawn("npx", ["next", "start", "-p", String(port)], { cwd, stdio: "ignore", detached: true });
  for (let i = 0; i < 120; i += 1) {
    if (await answers(url)) return server;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`next start did not answer on port ${port}`);
}

export function stopServer(server) {
  if (server) process.kill(-server.pid);
}

/** The page stands open where it opens, its text and measures in place, the preloader gone (components/Preloader.tsx). */
export const openPage = 'html[data-load~="fonts"][data-story-bounds][data-preloader="released"]';

/** Mirrors scrollAtStory in lib/story.ts. */
export function scrollAtStory(bounds, position) {
  const count = bounds.length - 1;
  const index = Math.min(Math.max(Math.floor(position), 0), count - 1);
  const start = bounds[index];
  const end = bounds[index + 1];
  return start + (end - start) * Math.min(Math.max(position - index, 0), 1);
}

/** The scroll offset of a position as the shot scripts take it: beyond the story's end it goes on down the page by screen heights, so 12 is the footer's end. */
export function pageScrollAt(bounds, position, height) {
  return scrollAtStory(bounds, position) + Math.max(position - (bounds.length - 1), 0) * height;
}

/**
 * Scrolls the page to a story position and waits until <html data-story> settles at it (ScrollSmoother lags about
 * 1.2 s), then two more frames. On the CPU a frame of the rooms at 1920 can take over 10 s, and GSAP's lag smoothing
 * then slows the smooth scroll, so settling can take several minutes there.
 */
export async function scrollToStory(page, position) {
  const bounds = (await page.getAttribute("html", "data-story-bounds")).split(",").map(Number);
  const y = scrollAtStory(bounds, position);
  await page.evaluate((top) => window.scrollTo(0, top), y);
  const target = bounds.length - 1 <= position ? bounds.length - 1 : position;
  await page.waitForFunction(
    (goal) => {
      const now = Number(document.documentElement.dataset.story);
      const state = (window.__storySettle ??= { last: NaN, still: 0 });
      state.still = Math.abs(now - state.last) < 1e-4 ? state.still + 1 : 0;
      state.last = now;
      return Math.abs(now - goal) < 0.003 && state.still >= 3;
    },
    target,
    { polling: 100, timeout: 600_000 },
  );
  await page.evaluate(() => {
    window.__storySettle = undefined;
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}
