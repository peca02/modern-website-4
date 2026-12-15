"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { anchorIds, type AnchorId } from "@/lib/beats";
import { weight, weightAt } from "@/lib/lighthouse/lantern";
import { store, type ScreenAnchor } from "@/lib/store";
import { anchorPoints } from "@/scene/anchorPoints";
import { clockworkWound } from "@/scene/clockwork";

/** How far a label's point has moved from its model point: the weight's rises with it (scene/tower/Weight.tsx). */
function liftOf(id: AnchorId): number {
  return id === "weight" ? weightAt(clockworkWound()) - weight.rest : 0;
}

/**
 * Projects the labels' model points into store.anchors every frame, in CSS pixels from the viewport's top left, for the
 * DOM labels to follow. Mounted after the Director, so the camera already stands where this frame draws it, lens
 * shift included, and the weight's point rises by the same winding the weight shows this frame.
 */
export function Anchors() {
  const point = useRef(new Vector3());

  useFrame((state) => {
    const { width, height } = state.size;
    const projected = point.current;
    for (const id of anchorIds) {
      const { x, y, z } = anchorPoints[id];
      projected.set(x, y + liftOf(id), z).project(state.camera);
      let anchor: ScreenAnchor | undefined = store.anchors.get(id);
      if (!anchor) {
        anchor = { x: 0, y: 0, visible: false };
        store.anchors.set(id, anchor);
      }
      anchor.x = ((projected.x + 1) / 2) * width;
      anchor.y = ((1 - projected.y) / 2) * height;
      anchor.visible = projected.z > -1 && projected.z < 1 && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1;
    }
  });

  return null;
}
