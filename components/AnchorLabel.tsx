"use client";

import { useRef } from "react";
import { anchorSpans, type AnchorId } from "@/lib/beats";
import { clockworkStages, crankWound } from "@/lib/build";
import { gsap, motion, useGSAP } from "@/lib/gsap";
import { subscribeLoad } from "@/lib/loadClock";
import { store } from "@/lib/store";
import { clearOfText, columnBoxes, labelObstacles, type Box } from "@/lib/textColumns";

type Side = "right" | "left";

/** What a label's caption stands over: the dark sea and shaded rooms, pale stone or sky, or pale only on portrait. */
type Ground = "dark" | "pale" | "pale-portrait";

const groundClass: Readonly<Record<Ground, string>> = {
  dark: "text-lamp",
  pale: "text-chart-ink",
  "pale-portrait": "text-chart-ink wide:text-lamp",
};

/** Room a label keeps from the viewport's edges, CSS pixels. */
const edgeRoom = 8;

/**
 * Labels that show only while their part is in a state, inside their span: the weight's until the lamp lights at a
 * third of the winding, and again whenever it falls back below (docs/ART_DIRECTION.md, Visual signature), so its
 * upright leader line never reaches the lit lens.
 */
const shownWhile: Partial<Record<AnchorId, () => boolean>> = {
  weight: () => crankWound(store.story.position, store.interaction.crank, store.motion === "still") < clockworkStages.lamp,
};

/**
 * A chart callout that follows a point of the scene (docs/ART_DIRECTION.md, Visual signature): a small dot on the
 * point and a 1 px leader line rising from it to the label. It follows store.anchors on gsap.ticker by transform, and
 * shows while the story is inside its span (lib/beats.ts anchorSpans) and its part is in the state it names (shownWhile),
 * the scene is live, the point is in the frame, and the whole label fits the viewport clear of every text column and of the header. The label reads to the right of its line, or to
 * the left where the right has no room; it keeps its side while that still fits. Its colour follows the ground its
 * caption stands over.
 */
export function AnchorLabel({ id, text, ground = "dark" }: Readonly<{ id: AnchorId; text: string; ground?: Ground }>) {
  const root = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const caption = useRef<HTMLSpanElement>(null);

  useGSAP(() => {
    const element = root.current;
    const dotElement = dot.current;
    const captionElement = caption.current;
    if (!element || !dotElement || !captionElement) return;
    const [from, to] = anchorSpans[id];
    const inState = shownWhile[id];
    const obstacles = labelObstacles();
    const shown = { visible: false, side: "right" as Side, transform: "" };
    let live = false;
    let tween: gsap.core.Tween | null = null;

    const fits = (x: number, y: number, side: Side, width: number, height: number, boxesNow: readonly Box[]) => {
      const dotRadius = dotElement.offsetWidth / 2;
      const top = y + captionElement.offsetTop;
      const box: Box = {
        left: side === "right" ? x - dotRadius : x - width,
        right: side === "right" ? x + width : x + dotRadius,
        top,
        bottom: Math.max(top + height, y + dotRadius),
      };
      const { width: viewWidth, height: viewHeight } = store.viewport;
      if (box.left < edgeRoom || box.top < edgeRoom || box.right > viewWidth - edgeRoom || box.bottom > viewHeight - edgeRoom) return false;
      return clearOfText(box, boxesNow);
    };

    const tick = () => {
      const position = store.story.position;
      const anchor = store.anchors.get(id);
      let visible = false;
      let side = shown.side;
      if (live && anchor?.visible && position >= from && position < to && (!inState || inState())) {
        const width = captionElement.offsetWidth;
        const height = captionElement.offsetHeight;
        const boxesNow = columnBoxes(obstacles);
        const other: Side = side === "right" ? "left" : "right";
        if (fits(anchor.x, anchor.y, side, width, height, boxesNow)) visible = true;
        else if (fits(anchor.x, anchor.y, other, width, height, boxesNow)) {
          visible = true;
          side = other;
        }
      }
      if (visible && anchor) {
        const transform = `translate3d(${anchor.x}px, ${anchor.y}px, 0)`;
        if (transform !== shown.transform) {
          element.style.transform = transform;
          shown.transform = transform;
        }
        if (side !== shown.side) {
          captionElement.style.transform = side === "left" ? "translateX(-100%)" : "";
          shown.side = side;
        }
      }
      if (visible !== shown.visible) {
        shown.visible = visible;
        tween?.kill();
        const autoAlpha = visible ? 1 : 0;
        if (store.motion === "still") {
          gsap.set(element, { autoAlpha });
          tween = null;
        } else {
          const { duration, ease } = motion();
          tween = gsap.to(element, { autoAlpha, duration: duration.beat, ease: visible ? ease.set : ease.lift });
        }
      }
    };

    const unsubscribe = subscribeLoad((snapshot) => {
      live = snapshot.scene === "ready";
    });
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      unsubscribe();
      tween?.kill();
    };
  });

  return (
    <div ref={root} data-anchor-label={id} className={`invisible absolute top-0 left-0 opacity-0 ${groundClass[ground]}`}>
      <span ref={dot} data-anchor-dot="" className="absolute size-1.5 -translate-1/2 rounded-full bg-current" />
      <span className="absolute bottom-0 left-0 h-12 w-px -translate-x-1/2 bg-current" />
      <span ref={caption} className="type-ui absolute bottom-13 left-0 whitespace-nowrap">
        {text}
      </span>
    </div>
  );
}
