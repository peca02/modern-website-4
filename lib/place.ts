import { ScrollTrigger } from "@/lib/gsap";
import { land, openAtLink } from "@/lib/jump";
import { store } from "@/lib/store";
import { pagePlaceAt, scrollAtPlace } from "@/lib/story";

/**
 * Where the page opens. The browser would restore a reloaded page by its height before the pins are set, which reaches
 * only into the first chapters, so the page keeps its own place and puts itself back there once they are. The place is a
 * position in the story, not pixels, so a window of another size opens at the same one. Client only.
 */

const placeKey = "holdfast-place";

/** Storage may be blocked by the browser's settings; the page then opens at its start. */
function keepPlace(): void {
  try {
    window.sessionStorage.setItem(placeKey, String(pagePlaceAt(store.scroll.y)));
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

  window.addEventListener("pagehide", keepPlace);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") keepPlace();
  });
}
