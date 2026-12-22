"use client";

import { useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";

/**
 * Metres from the tower's axis beyond which nothing that stands on the rock is drawn. The haze leaves the tower there, about
 * 15 px tall on a screen 900 px high, within 5/255 of the sky behind it, so its going shows in no frame.
 */
const drawnWithin = 3800;

/** The reef and everything built on it, at rest while the eye stands far out at sea in Landfall. */
export function Works({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null);

  useFrame((state) => {
    const { x, z } = state.camera.position;
    if (group.current) group.current.visible = Math.hypot(x, z) < drawnWithin;
  });

  return <group ref={group}>{children}</group>;
}
