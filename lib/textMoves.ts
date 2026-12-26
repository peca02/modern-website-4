import type { Entrance } from "@/lib/entrances";
import { gsap, motion, SplitText } from "@/lib/gsap";
import { loadSnapshot } from "@/lib/loadClock";

/**
 * The motions by which texts come and go (docs/ART_DIRECTION.md, Motion language, Entrances and Exits), each in its own
 * place on the screen. At rest a text carries no inline style but, while it is out, opacity 0. Client only.
 */

/** Course: seconds between two rows, and the share of a row's height by which it slides in; then it is set down by a few pixels. */
const course = { rows: 0.09, slide: 0.5, lift: 3, downAt: 0.5, down: 0.12 };

/** Surface: a text's own heights by which it lies under its waterline, and the room its letters keep round it, in percent. */
const surface = { depth: 105, above: 20, beside: 10 };

/** Depth: a text's size far away and as it passes the camera. */
const depth = { far: 0.72, near: 1.5 };

/** Flash: the width of the beam's soft edge in shares of the text, and a title's weight under it, settling over some seconds. */
const flash = { edge: 0.25, weight: 640, settles: 1.8 };

/** The clip's lower edge stands still on the screen while the text moves by `down` percent of its height. */
const waterline = (down: number) => `inset(${-surface.above}% ${-surface.beside}% ${down - 5}% ${-surface.beside}%)`;

const rowHeight = (element: HTMLElement) => Number.parseFloat(getComputedStyle(element).lineHeight);

/** Stands between two rows while SplitText parts them: a character no text holds. */
const rowEnd = "\u2028";

/**
 * Parts a text into the rows in which the browser has laid it, or null where it moves whole: before the fonts have loaded
 * and the preloader has let go, and where it is more than plain words, such as a control. The rows are read from the page
 * rather than left to SplitText, which sets every word apart to find them: a word that just fits then falls a row lower.
 */
function splitRows(element: HTMLElement): SplitText | null {
  const { done, released } = loadSnapshot();
  const text = element.firstChild;
  if (released === null || !done.has("fonts") || !(text instanceof Text) || element.childNodes.length > 1) return null;
  const range = document.createRange();
  let start = 0;
  let row = -Infinity;
  const parted = text.data
    .split(" ")
    .map((word, index) => {
      range.setStart(text, start);
      range.setEnd(text, start + 1);
      start += word.length + 1;
      const { top } = range.getBoundingClientRect();
      const falls = top > row + 1;
      row = top;
      return index === 0 ? word : `${falls ? rowEnd : " "}${word}`;
    })
    .join("");
  const split = SplitText.create(element, { type: "words", aria: "none", reduceWhiteSpace: false, prepareText: () => parted, wordDelimiter: { delimiter: rowEnd, replaceWith: " " } });
  gsap.set(split.words, { display: "block", whiteSpace: "nowrap" });
  return split;
}

/** Rises from below a waterline that stands still. */
export function surfaceIn(element: HTMLElement): gsap.core.Tween {
  const { duration, ease } = motion();
  return gsap.fromTo(
    element,
    { yPercent: surface.depth, clipPath: waterline(surface.depth) },
    { yPercent: 0, clipPath: waterline(0), duration: duration.set, ease: ease.set, clearProps: "transform,clipPath" },
  );
}

export type TextMove = {
  readonly moving: () => boolean;
  readonly showing: () => boolean;
  /** Comes in after some seconds, by its entrance; one still on its way out comes back from where it is, at once. */
  readonly enter: (delay: number, forward: boolean) => void;
  readonly leave: (forward: boolean) => void;
  /** Takes its state at once. */
  readonly place: (shown: boolean) => void;
};

/**
 * One text's motions. `start` is how it enters as the story runs forward, `end` how it leaves then; scrolling back they
 * play the other way round. `moved` is called when a motion has come to rest.
 */
export function createTextMove(element: HTMLElement, start: Entrance, end: Entrance, moved: () => void): TextMove {
  /** The wait before an entrance. */
  let wait: gsap.core.Tween | null = null;
  /** The text's motion as a whole, and beside it that of its rows or of the light on it, which goes on while the text already leaves. */
  let whole: gsap.core.Animation | null = null;
  let parts: gsap.core.Timeline | null = null;
  let rows: SplitText | null = null;

  const styles = ["transform", "opacity", "clipPath", ...(start === "flash" ? ["maskImage", "maskClip", "fontWeight"] : [])].join();

  const place = (shown: boolean) => {
    wait?.kill();
    whole?.kill();
    parts?.kill();
    wait = whole = parts = null;
    rows?.revert();
    rows = null;
    gsap.set(element, { clearProps: styles });
    if (!shown) gsap.set(element, { opacity: 0 });
  };

  const showing = () => Number(gsap.getProperty(element, "opacity")) > 0;

  const wholeDone = () => {
    whole = null;
    if (parts) return;
    place(true);
    moved();
  };
  const partsDone = () => {
    parts = null;
    if (whole) return;
    place(true);
    moved();
  };

  /** Rows slide in from the left and the right in turn, each set down at the end. */
  const layCourse = (laid: readonly Element[], onComplete: () => void) => {
    const { duration, ease } = motion();
    const slide = rowHeight(element) * course.slide;
    gsap.set(laid, { x: (index: number) => (index % 2 === 0 ? -slide : slide), y: -course.lift, opacity: 0 });
    return gsap
      .timeline({ onComplete })
      .to(laid, { x: 0, opacity: 1, duration: duration.set, ease: ease.set, stagger: course.rows }, 0)
      .to(laid, { y: 0, duration: course.down, ease: ease.set, stagger: course.rows }, course.downAt);
  };

  /** A beam passes over the text from the tower's side, the right, whole at once. */
  const passBeam = () => {
    const { duration, ease } = motion();
    const beam = { share: 0 };
    const light = () => {
      const lit = beam.share * (1 + flash.edge) - flash.edge;
      element.style.maskImage = `linear-gradient(to left, rgb(0 0 0 / 1) ${lit * 100}%, rgb(0 0 0 / 0) ${(lit + flash.edge) * 100}%)`;
    };
    element.style.maskClip = "no-clip";
    light();
    const timeline = gsap.timeline({ onComplete: partsDone }).to(beam, {
      share: 1,
      duration: duration.set,
      ease: ease.flash,
      onUpdate: light,
      onComplete: () => {
        element.style.maskImage = "";
        element.style.maskClip = "";
      },
    });
    if (element.matches("h2")) {
      const { fontWeight } = getComputedStyle(element);
      timeline.fromTo(element, { fontWeight: flash.weight }, { fontWeight, duration: flash.settles, ease: ease.flash }, 0);
    }
    return timeline;
  };

  const begin = (forward: boolean) => {
    wait = null;
    const { duration, ease } = motion();
    switch (forward ? start : end) {
      case "course":
        rows = splitRows(element);
        if (rows) {
          parts = layCourse(rows.words, partsDone);
          gsap.set(element, { opacity: 1 });
        } else {
          whole = layCourse([element], wholeDone);
        }
        break;
      case "surface":
        gsap.set(element, { opacity: 1 });
        whole = surfaceIn(element).eventCallback("onComplete", wholeDone);
        break;
      case "depth":
        whole = gsap.fromTo(
          element,
          { scale: forward ? depth.far : depth.near, opacity: 0 },
          { scale: 1, opacity: 1, duration: duration.set, ease: ease.set, onComplete: wholeDone },
        );
        break;
      case "flash":
        gsap.set(element, { opacity: 1 });
        parts = passBeam();
        break;
    }
  };

  return {
    moving: () => wait !== null || whole !== null || parts !== null,
    showing,
    place,
    enter: (delay, forward) => {
      if (showing()) {
        whole?.kill();
        const { duration, ease } = motion();
        const surfaced = element.style.clipPath === "" ? {} : { clipPath: waterline(0) };
        whole = gsap.to(element, { x: 0, y: 0, yPercent: 0, scale: 1, opacity: 1, ...surfaced, duration: duration.set, ease: ease.set, onComplete: wholeDone });
        return;
      }
      if (delay > 0) wait = gsap.delayedCall(delay, begin, [forward]);
      else begin(forward);
    },
    leave: (forward) => {
      if (!showing()) {
        place(false);
        return;
      }
      whole?.kill();
      const { duration, ease } = motion();
      const gone = {
        course: { x: -rowHeight(element) * course.slide, opacity: 0 },
        surface: { yPercent: surface.depth, clipPath: waterline(surface.depth) },
        depth: { scale: forward ? depth.near : depth.far, opacity: 0 },
        flash: { opacity: 0 },
      }[forward ? end : start];
      if ("clipPath" in gone && element.style.clipPath === "") gsap.set(element, { clipPath: waterline(0) });
      whole = gsap.to(element, {
        ...gone,
        duration: duration.exit,
        ease: ease.lift,
        onComplete: () => {
          place(false);
          moved();
        },
      });
    },
  };
}
