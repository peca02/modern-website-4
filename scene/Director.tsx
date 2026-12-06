"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { PerspectiveCamera, SRGBColorSpace, Vector3, type Color, type DirectionalLight, type HemisphereLight } from "three";
import { chapterIds, chapterPlacement, layout } from "@/lib/beats";
import { palette } from "@/lib/palette";
import { store } from "@/lib/store";
import { airAt, createAir, createShot, shotAt, sunDirection } from "@/scene/direction";
import { atmosphere, updateAtmosphere } from "@/scene/sky/atmosphere";
import { toneMapping } from "@/scene/sky/toneMapping";

/**
 * Where a side column's centre sits across a wide screen (components/Chapter.tsx: five of twelve columns from
 * the left margin); centred text and portrait screens use the middle. The horizon there is solved to the page
 * colour, and on wide screens with the text at the side the glow fades out around it.
 */
const sideColumnCentre = 0.22;

/**
 * Reads the store every frame and sets the camera with its lens shift and the atmosphere: sun, fog, clouds and
 * the horizon, whose radiance behind the text column is solved so that it displays as the page colour. Publishes
 * the horizon's screen row on <html> as data-horizon for the horizon probe in scripts/shots.mjs.
 */
export function Director() {
  const background = useRef<Color>(null);
  const sun = useRef<DirectionalLight>(null);
  const sky = useRef<HemisphereLight>(null);
  const shot = useRef(createShot());
  const air = useRef(createAir());
  const scratch = useRef({ sun: new Vector3(), forward: new Vector3(), point: new Vector3(), probe: new Vector3() });
  const published = useRef("");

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
    camera.updateMatrixWorld();

    // The horizon straight ahead, and the direction along it behind the text column.
    const { sun: sunDir, forward, point, probe } = scratch.current;
    camera.getWorldDirection(forward);
    forward.setY(0).normalize();
    point.copy(camera.position).addScaledVector(forward, 1e5).project(camera);
    const horizonY = point.y;
    const placement = chapterPlacement[chapterIds[store.story.chapter] ?? "low-water"];
    const aside = shape === "wide" && (placement === "side" || placement === "bottom");
    probe.set(aside ? sideColumnCentre * 2 - 1 : 0, horizonY, 0.5).unproject(camera).sub(camera.position).setY(0).normalize();
    const row = String(Math.round(((1 - horizonY) / 2) * height));
    if (row !== published.current) {
      document.documentElement.dataset.horizon = row;
      published.current = row;
    }

    const conditions = airAt(store.story.position, air.current);
    updateAtmosphere({
      sunDirection: sunDirection(store.timeOfDay, sunDir),
      page: store.page.colour,
      operator: toneMapping.operator,
      exposure: toneMapping.exposure,
      probe,
      maskGlow: aside,
      fogDensity: conditions.fogDensity,
      fogHeight: conditions.fogHeight,
      glow: conditions.glow,
      cloudCover: conditions.cloudCover,
      time: store.clock.time,
    });

    const [r, g, b] = store.page.colour;
    background.current?.setRGB(r, g, b, SRGBColorSpace);

    const { uSunDirection, uSunLight, uHorizon, uZenith } = atmosphere;
    if (sun.current) {
      sun.current.position.copy(uSunDirection.value).multiplyScalar(60);
      sun.current.color.setRGB(uSunLight.value.x, uSunLight.value.y, uSunLight.value.z);
    }
    if (sky.current) {
      const zenith = uZenith.value;
      const horizon = uHorizon.value;
      sky.current.color.setRGB((zenith.x + horizon.x) * 1.5, (zenith.y + horizon.y) * 1.5, (zenith.z + horizon.z) * 1.5);
      sky.current.groundColor.setRGB(horizon.x * 0.8, horizon.y * 0.8, horizon.z * 0.8);
    }
  });

  return (
    <>
      <color ref={background} attach="background" args={[palette.seaFog]} />
      <hemisphereLight ref={sky} intensity={1} />
      <directionalLight ref={sun} intensity={1} />
    </>
  );
}
