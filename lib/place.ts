import { chapterCount, chapterIds, isChapterId, nightMix, timeOfDay } from "@/lib/beats";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { placeKey, toneKey } from "@/lib/holdPage";
import { jumpDrawn, land, openAtLink } from "@/lib/jump";
import { markLoaded } from "@/lib/loadClock";
import { rgbToCss } from "@/lib/palette";
import { store } from "@/lib/store";
import { pagePlaceAt, scrollAtPlace } from "@/lib/story";

/**
 * Where the page opens. The browser would restore a reloaded page by its height before the pins are set, which reaches
 * only into the first chapters, so the page keeps its own place and puts itself back there once they are. The place is a
 * position in the story, not pixels, so a window of another size opens at the same one. Client only.
 */

/** Storage may be blocked by the browser's settings; the page then opens at its start. */
function keepPlace(): void {
  try {
    window.sessionStorage.setItem(placeKey, String(pagePlaceAt(store.scroll.y)));
    window.sessionStorage.setItem(toneKey, rgbToCss(store.page.colour));
  } catch {
    return;
  }
}

function keptPlace(): number | null {
  try {
    const kept = window.sessionStorage.getItem(placeKey);
    const place = kept === null ? Number.NaN : Number(kept);
    return Number.isFinite(place) && place >= 0 ? place : null;
  } catch {
    return null;
  }
}

/** Whether the visitor returns to a page they have had open: by a reload, or back or forward from another page. */
function returns(): boolean {
  const [entry] = performance.getEntriesByType("navigation");
  return entry instanceof PerformanceNavigationTiming && (entry.type === "reload" || entry.type === "back_forward");
}

/** Where the page will open: a story position, and beyond the story's end screen heights below it. */
function openingPlace(): number {
  const kept = returns() ? keptPlace() : null;
  if (kept !== null) return kept;
  const id = window.location.hash.slice(1);
  return isChapterId(id) ? chapterIds.indexOf(id) : 0;
}

/** The page's tone where it will open (lib/pageTone.ts), before it stands there. */
export function openingTone(): number {
  return nightMix(timeOfDay(Math.min(openingPlace(), chapterCount)));
}

/** Takes the scroll restoration from the browser, through ScrollTrigger, which sets it again at every refresh. */
export function takeScrollRestoration(): void {
  ScrollTrigger.clearScrollMemory("manual");
}

let opened = false;

/**
 * Puts the page where it opens, once the pins are set: where the visitor left it, or at the chapter its link names. From
 * then on it keeps its place whenever it is hidden or left; not before, or a page reloaded twice in a row would forget it.
 * A page the browser brings back whole needs none of this.
 */
export function openPage(): void {
  if (opened) return;
  opened = true;
  const place = returns() ? keptPlace() : null;
  if (place === null) openAtLink();
  else land(Math.min(Math.round(scrollAtPlace(place)), ScrollTrigger.maxScroll(window)));

  // The preloader covers the page until it stands there, on the screen too: a scene already drawing has to catch up.
  const settled = () => {
    if (!jumpDrawn()) return;
    gsap.ticker.remove(settled);
    markLoaded("place");
  };
  gsap.ticker.add(settled);
  settled();

  window.addEventListener("pagehide", keepPlace);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") keepPlace();
  });
}
