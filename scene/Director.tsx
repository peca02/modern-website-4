"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { PerspectiveCamera, SRGBColorSpace, Vector3, type Color, type DirectionalLight } from "three";
import { chapterIds, chapterPlacement } from "@/lib/beats";
import { closingProgress, closingShown, createReadings, readingsAt } from "@/lib/build";
import { gsap, motion } from "@/lib/gsap";
import { standsOverDark } from "@/lib/ground";
import { advanceLens, facePanel } from "@/lib/light";
import { lamp as lanternLamp, weightAt } from "@/lib/lighthouse/lantern";
import { reefHeight } from "@/lib/lighthouse/reef";
import { tideHeight } from "@/lib/lighthouse/tide";
import { bed } from "@/lib/lighthouse/tower";
import { palette } from "@/lib/palette";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { smoothstep } from "@/lib/track";
import { clockworkWound } from "@/scene/clockwork";
import { airAt, crane, createAir, createHandLamp, createPose, createStorm, handLampAt, moonAt, openingFog, poseAt, shapeOf, softnessAt, stormAt, stormTime, sunDirection } from "@/scene/direction";
import { updateHandLamp } from "@/scene/handLamp";
import { advanceFlash } from "@/scene/lantern/flash";
import { advanceLamp, lampWound } from "@/scene/lantern/lampLight";
import { advanceShip } from "@/scene/ship/ride";
import { updateSection } from "@/scene/section";
import { atmosphere, updateAtmosphere } from "@/scene/sky/atmosphere";
import { toneMapping } from "@/scene/sky/toneMapping";
import { updateBreaks } from "@/scene/storm/breaks";
import { advanceStormWaves } from "@/scene/storm/waves";
import { createShadowState, sunShadowUniforms, updateSunShadow } from "@/scene/sunShadow";
import { updateShaftLight } from "@/scene/tower/shaftLight";
import { updateTrial } from "@/scene/trial";

/**
 * Where a side column's centre sits across a wide screen (components/Chapter.tsx: five of twelve columns from
 * the left margin); centred text and portrait screens use the middle. The horizon there is solved to the page
 * colour, and on wide screens with the text at the side the glow fades out around it.
 */
const sideColumnCentre = 0.22;

/**
 * How far from the nearest text column on screen, as a share of the viewport's height, the horizon row must stand
 * for the sunset glow to stay whole; nearer, it eases back to the solved state (docs/ART_DIRECTION.md, Sky).
 */
const glowMargin = 0.2;

/** 0 where the horizon row lies behind a text on screen, 1 from glowMargin away from every one; a text counts by its share. */
function glowFreeAt(row: number, height: number): number {
  let free = 1;
  const { count, spans } = store.text;
  for (let i = 0; i < count; i += 1) {
    const span = spans[i];
    if (!span) continue;
    const gap = row < span.top ? span.top - row : row > span.bottom ? row - span.bottom : 0;
    free = Math.min(free, 1 - span.share * (1 - smoothstep(0, glowMargin * height, gap)));
  }
  return free;
}

/** The reef above the water lies within these metres of its middle and under this height (lib/lighthouse/reef.ts); a look is followed through them in so many steps. */
const reefBounds = { radius: 32, top: 4.6, steps: 48 } as const;

/** Whether a look from the eye along `way` meets the rock above still water. */
function meetsReef(eye: Vector3, way: Vector3, water: number): boolean {
  if (way.y >= 0) return false;
  // Where the look is inside the circle round the reef, and between its top and the water, in lengths of `way`.
  const a = way.x * way.x + way.z * way.z;
  const b = eye.x * way.x + eye.z * way.z;
  const c = eye.x * eye.x + eye.z * eye.z - reefBounds.radius * reefBounds.radius;
  const under = b * b - a * c;
  if (under <= 0) return false;
  const from = Math.max((-b - Math.sqrt(under)) / a, (reefBounds.top - eye.y) / way.y, 0);
  const to = Math.min((-b + Math.sqrt(under)) / a, (water - eye.y) / way.y);
  for (let i = 0; i <= reefBounds.steps && from < to; i += 1) {
    const t = from + ((to - from) * i) / reefBounds.steps;
    if (reefHeight(eye.x + t * way.x, eye.z + t * way.z) > eye.y + t * way.y) return true;
  }
  return false;
}

/**
 * Reads the store every frame and sets the camera with its lens shift and the atmosphere: sun, moon, stars, fog, clouds
 * and the horizon, whose radiance behind the text column is solved so that it displays as the page colour; and the one
 * light, the sun's and from the climb's end the moon's, with its shadow for the tier (scene/sunShadow.ts). Publishes the
 * horizon's screen row on <html> as data-horizon for the horizon probe in scripts/shots.mjs. Carries the keeper's hand
 * lamp with the camera through the climb, and on the scene clock lights the lamp's flame (scene/lantern/lampLight.ts),
 * turns the lens (lib/light.ts) and, the moment the winding is full, plays the climax's flash (scene/lantern/flash.ts)
 * with the panel nearest to facing the camera turned to face it; none of these play when the page has jumped. Before it poses the camera it lays Landfall's ship on the
 * swell (scene/ship/ride.ts), on whose deck the visitor stands there.
 */
export function Director() {
  const background = useRef<Color>(null);
  const sun = useRef<DirectionalLight>(null);
  const pose = useRef(createPose());
  const air = useRef(createAir());
  const storm = useRef(createStorm());
  const scratch = useRef({ sun: new Vector3(), forward: new Vector3(), point: new Vector3(), probe: new Vector3(), look: new Vector3() });
  const moon = useRef({ direction: new Vector3(), light: 0, stars: 0 });
  const published = useRef("");
  const readings = useRef(createReadings());
  const shadowState = useRef(createShadowState(tiers[store.tier]));
  const handLamp = useRef(createHandLamp());
  const jumps = useRef(0);
  const flashEase = useRef<((progress: number) => number) | null>(null);

  useFrame((state, delta) => {
    if (!store.clock.frozen) store.clock.time += delta;
    // After a jump nothing that lives on the clock plays: what changed on the way was not seen (lib/jump.ts).
    const jumped = store.jump.count !== jumps.current;
    jumps.current = store.jump.count;
    const instant = store.clock.frozen || store.motion === "still";
    const wound = clockworkWound();
    advanceLamp(store.lamp, store.clock.time, lampWound(wound), instant || jumped);
    if (jumped && store.lamp.level <= 0) store.lens.angle = 0;
    advanceLens(store.lens, store.clock.time, store.story.position, wound, store.lamp.level);

    const { width, height } = state.size;
    const shape = shapeOf(width / height);
    advanceShip(store.ship, store.story.position);
    const current = poseAt(store.story.position, width / height, pose.current, wound, store.ship);

    store.lens.bearing = Math.atan2(current.eye.z - lanternLamp.focus[2], current.eye.x - lanternLamp.focus[0]);
    flashEase.current ??= gsap.parseEase(motion().ease.flash);
    if (advanceFlash(store.flash, store.clock.time, wound >= 100, instant || jumped, flashEase.current)) {
      facePanel(store.lens, store.lens.bearing);
    }

    const camera = state.camera;
    camera.position.set(current.eye.x, current.eye.y, current.eye.z);
    camera.lookAt(current.target.x, current.target.y, current.target.z);
    if (current.roll !== 0) camera.rotateZ(-current.roll);
    if (camera instanceof PerspectiveCamera) {
      camera.fov = current.fov;
      camera.setViewOffset(width, height, -current.shiftX * width, current.shiftY * height, width, height);
    }
    camera.updateMatrixWorld();
    const lamp = handLampAt(store.story.position, handLamp.current);
    updateHandLamp(camera, lamp.intensity, lamp.reach, lamp.fill);

    // The horizon straight ahead, and the direction along it behind the text column.
    const { sun: sunDir, forward, point, probe, look } = scratch.current;
    camera.getWorldDirection(forward);
    forward.setY(0).normalize();
    point.copy(camera.position).addScaledVector(forward, 1e5).project(camera);
    const horizonY = point.y;
    const placement = chapterPlacement[chapterIds[store.story.chapter] ?? "low-water"];
    const aside = shape === "wide" && (placement === "side" || placement === "bottom");
    probe.set(aside ? sideColumnCentre * 2 - 1 : 0, horizonY, 0.5).unproject(camera).sub(camera.position).setY(0).normalize();
    const horizonRow = ((1 - horizonY) / 2) * height;
    store.horizon = horizonRow;
    const { pointer } = store;
    pointer.overReef = pointer.inside && standsOverDark("rock") && meetsReef(camera.position, look.set(pointer.nx, pointer.ny, 0.5).unproject(camera).sub(camera.position), tideHeight(store.tide));
    const row = String(Math.round(horizonRow));
    if (row !== published.current) {
      document.documentElement.dataset.horizon = row;
      published.current = row;
    }

    updateSection(store.story.position);
    updateTrial();
    updateShaftLight(store.story.position);
    advanceStormWaves(store.storm, store.story.position, store.clock.time, instant);
    updateBreaks();

    const weather = stormAt(store.story.position, storm.current);
    const conditions = airAt(store.story.position, air.current);
    updateAtmosphere({
      sunDirection: sunDirection(store.timeOfDay, sunDir),
      moon: moonAt(store.story.position, moon.current),
      page: store.page.colour,
      exposure: toneMapping.exposure,
      probe,
      maskGlow: aside,
      glowFree: glowFreeAt(horizonRow, height),
      fogDensity: conditions.fogDensity * openingFog(store.opening.cleared),
      fogHeight: conditions.fogHeight,
      glow: conditions.glow,
      cloudCover: conditions.cloudCover,
      deck: weather.sky,
      dimmed: weather.dimmed,
      stormTime: stormTime(store.story.position, store.clock.time, store.motion === "still"),
      softness: softnessAt(store.story.position),
      pixels: height * state.gl.getPixelRatio(),
      time: store.clock.time,
    });

    const [r, g, b] = store.page.colour;
    background.current?.setRGB(r, g, b, SRGBColorSpace);

    const { uSunDirection, uSunLight } = atmosphere;
    const light = sun.current;
    if (light) {
      light.color.setRGB(uSunLight.value.x, uSunLight.value.y, uSunLight.value.z);
      const position = store.story.position;
      const closing = closingShown(closingProgress(position, store.interaction.stone), store.motion === "still");
      const setAt = store.interaction.stoneSetAt;
      const shadow = shadowState.current;
      shadow.tier = tiers[store.tier];
      shadow.sun.copy(uSunDirection.value);
      shadow.position = position;
      shadow.closing = closing;
      shadow.release = Number.isNaN(setAt) ? -1 : Math.min(store.clock.time - setAt, crane.releaseSeconds);
      shadow.weight = weightAt(wound);
      shadow.lens = store.lens.angle;
      shadow.width = width;
      shadow.height = height;
      updateSunShadow(light, camera, shadow);
      sunShadowUniforms.uTowerSpan.value.set(bed.floor, readingsAt(position, closing, readings.current).top);
    }
    store.jump.drawn = store.jump.count;
  });

  return (
    <>
      <color ref={background} attach="background" args={[palette.seaFog]} />
      <directionalLight ref={sun} intensity={1} castShadow />
    </>
  );
}
