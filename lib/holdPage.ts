/**
 * What the preloader needs before the site's code has arrived (docs/ART_DIRECTION.md, Site-wide elements): app/layout.tsx
 * writes holdPage into the page as an inline script, which the browser runs before it paints anything.
 */

/** Where the page keeps its place in the story, and the page colour there, while it is away (lib/place.ts). */
export const placeKey = "holdfast-place";
export const toneKey = "holdfast-tone";

/** Seconds after which the page opens by itself when the site's code has not arrived. */
export const codeSeconds = 12;

export type HoldOptions = {
  toneKey: string;
  /** The page colour at each chapter's start, for a page opened at a chapter's link. */
  chapterTones: Readonly<Record<string, string>>;
  /** Below this luminance the ground takes the night's ink (lib/palette.ts nightLuminance). */
  nightLuminance: number;
  codeSeconds: number;
};

/**
 * Covers the page (data-preloader "held", which without JavaScript is never set), in the colour of the place where it will
 * open, and keeps it from scrolling by wheel, touch and keys until the preloader lets go. The scrollbar stays where it is,
 * so nothing shifts when the page opens; a page moved by it opens there. It runs alone in the page, as text, so it uses
 * nothing from outside itself.
 */
export function holdPage(options: HoldOptions): void {
  const html = document.documentElement;
  html.dataset.preloader = "held";
  let tone: string | null = null;
  const entry = performance.getEntriesByType("navigation")[0];
  if (entry && "type" in entry && (entry.type === "reload" || entry.type === "back_forward")) {
    try {
      tone = window.sessionStorage.getItem(options.toneKey);
    } catch {
      tone = null;
    }
  }
  tone ??= options.chapterTones[window.location.hash.slice(1)] ?? null;
  if (tone) {
    html.style.setProperty("--color-opening", tone);
    const [red = 1, green = 1, blue = 1] = (tone.match(/\d+/g) ?? []).map((channel) => (Number(channel) / 255) ** 2.2);
    html.toggleAttribute("data-dark-opening", 0.2126 * red + 0.7152 * green + 0.0722 * blue < options.nightLuminance);
  }
  const scrollKeys = [" ", "PageDown", "PageUp", "End", "Home", "ArrowDown", "ArrowUp"];
  const keep = (event: Event) => {
    if (html.dataset.preloader !== "held") {
      window.removeEventListener(event.type, keep);
      return;
    }
    if (event instanceof KeyboardEvent && (event.target !== document.body || !scrollKeys.includes(event.key))) return;
    // A wheel with Ctrl zooms the page.
    if (event instanceof WheelEvent && event.ctrlKey) return;
    event.preventDefault();
  };
  for (const type of ["wheel", "touchmove", "keydown"]) window.addEventListener(type, keep, { passive: false });
  window.setTimeout(() => {
    if (html.dataset.load === undefined) html.dataset.preloader = "released";
  }, options.codeSeconds * 1000);
}
