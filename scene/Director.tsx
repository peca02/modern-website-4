"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { PerspectiveCamera, SRGBColorSpace, type Color, type DirectionalLight, type HemisphereLight } from "three";
import { layout } from "@/lib/beats";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { clamp01, lerp } from "@/lib/track";
import { createShot, shotAt } from "@/scene/direction";

/** Temporary sun for phase 0: rises east of the camera, sets west, dims with the page. Phase 1 brings the sky. */
const sunrise = 5.6;
const sunset = 19.3;

/**
 * Reads the store every frame and sets the camera, its lens shift, the clear colour and the light.
 * The clear colour is the page colour, so the canvas and the page match.
 */
export function Director() {
  const background = useRef<Color>(null);
  const sun = useRef<DirectionalLight>(null);
  const sky = useRef<HemisphereLight>(null);
  const shot = useRef(createShot());

  useFrame((state, delta) => {
    if (!store.clock.frozen) store.clock.time += delta;

    const { width, height } = state.size;
    const shape = width / height >= layout.wideAspect ? "wide" : "portrait";
    const current = shotAt(store.story.position, shape, shot.current);

    const camera = state.camera;
    camera.position.set(
      Math.sin(current.azimuth) * current.distance,
      current.height,
      Math.cos(current.azimuth) * current.distance,
    );
    camera.lookAt(0, current.targetY, 0);
    if (camera instanceof PerspectiveCamera) {
      camera.fov = current.fov;
      camera.setViewOffset(width, height, -current.shiftX * width, current.shiftY * height, width, height);
    }

    const [r, g, b] = store.page.colour;
    background.current?.setRGB(r, g, b, SRGBColorSpace);

    const day = clamp01((store.timeOfDay - sunrise) / (sunset - sunrise));
    const elevation = Math.max(Math.sin(day * Math.PI), 0.05) * 0.95;
    const bearing = lerp(-1.4, 1.4, day) + current.azimuth;
    const light = 1 - store.page.mix;
    if (sun.current) {
      sun.current.position.set(Math.sin(bearing) * 40, Math.sin(elevation) * 40, Math.cos(bearing) * 40);
      sun.current.intensity = 0.1 + 2.4 * light;
    }
    if (sky.current) sky.current.intensity = 0.15 + 0.85 * light;
  });

  return (
    <>
      <color ref={background} attach="background" args={[palette.seaFog]} />
      <hemisphereLight ref={sky} args={[palette.seaFog, palette.granite, 1]} />
      <directionalLight ref={sun} position={[20, 30, 20]} intensity={2.4} />
    </>
  );
}
