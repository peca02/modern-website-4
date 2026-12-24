import { storm, thresholds } from "@/lib/beats";
import { nextGreatCrest } from "@/lib/lighthouse/storm";
import { store, type Store } from "@/lib/store";
import { stormTime } from "@/scene/direction";

/**
 * Seconds of the clock from where the storm's sea starts to rise, the eye still 2 km off, to the first great crest at the
 * tower, over and above what the scroll to the tower adds: about what the page's own passage from the ship takes over
 * the rest of the way, so the water strikes the tower a quarter of a second after it has stopped.
 */
const strikesAfter = 0.9;

/**
 * Lets a great wave break on the tower as the visitor comes to it (docs/ART_DIRECTION.md, Signature moments 7). The
 * crests come in their own uneven rhythm on the clock, so without this a visitor could wait half a minute for one. The
 * moment the sea starts to rise, before any of its waves show, their time is shifted so that a great crest reaches the
 * tower at the arrival, with another high one behind it; from there on they run as ever, with the clock and the scroll.
 * The shift stays through the storm, so scrolling back in it plays it backwards, and is set anew each time the story comes
 * from before it; a page opened in the storm gets it at once. None with a frozen clock or reduced motion, whose stills
 * stay reproducible. Called once a frame by the Director, before anything reads waveTime.
 */
export function advanceStormWaves(waves: Store["storm"], position: number, clock: number, instant: boolean): void {
  if (instant || position <= storm.rises[0]) {
    waves.set = false;
    waves.shift = 0;
    return;
  }
  if (waves.set || position >= storm.passes[1]) return;
  waves.set = true;
  const now = stormTime(position, clock, false);
  const strikes = Math.max(stormTime(thresholds.tower, clock, false), now) + strikesAfter;
  waves.shift = nextGreatCrest(strikes) - strikes;
}

/** The time the storm's waves live on, and with them their spray, the water on the wall and the white water they leave. */
export function waveTime(): number {
  return stormTime(store.story.position, store.clock.time, store.motion === "still") + store.storm.shift;
}
