"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BackSide,
  DoubleSide,
  FrontSide,
  Group,
  HalfFloatType,
  InstancedMesh,
  Mesh,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";
import { markLoaded, markSceneFailed } from "@/lib/loadClock";
import { mark } from "@/lib/perf";
import { tiers } from "@/lib/quality";
import { store } from "@/lib/store";

/** The side three draws into the shadow map for each side of a material (WebGLShadowMap). */
const shadowSide = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide } as const;

/**
 * Compiles objects as three draws them into a render target (the shadow map, the HDR chain's buffer): a program's key
 * includes whether it draws into one, where three turns tone mapping off and keeps the output linear. compileAsync
 * creates the programs at once, so the target only needs to be set while it is called.
 */
function compileUnderTarget(gl: WebGLRenderer, objects: Object3D, camera: Camera, scene: Scene): Promise<unknown> {
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const previous = gl.getRenderTarget();
  gl.setRenderTarget(target);
  const compiled = gl.compileAsync(objects, camera, scene);
  gl.setRenderTarget(previous);
  return compiled.finally(() => target.dispose());
}

/**
 * Compiles the shadow casters' depth materials as the shadow map will use them: three copies the side and the
 * clipping planes from each caster's material, and draws into a render target. Without this their programs would
 * compile when a caster is first drawn into the map, stalling that frame (the crane only appears in Foundation).
 */
function compileShadowCasters(gl: WebGLRenderer, scene: Scene, camera: Camera): Promise<unknown> {
  const casters = new Group();
  scene.traverse((object) => {
    if (!(object instanceof Mesh) || !object.castShadow) return;
    const material: Material | Material[] = object.material;
    const depth: Material | undefined = object.customDepthMaterial;
    if (Array.isArray(material) || !depth) return;
    depth.side = material.shadowSide ?? shadowSide[material.side];
    depth.clippingPlanes = material.clippingPlanes;
    depth.clipShadows = material.clipShadows;
    depth.clipIntersection = material.clipIntersection;
    casters.add(object instanceof InstancedMesh ? new InstancedMesh(object.geometry, depth, object.count) : new Mesh(object.geometry, depth));
  });
  return compileUnderTarget(gl, casters, camera, scene);
}

/**
 * Compiles every shader before the first frame (without blocking the main thread where the browser
 * compiles in parallel), as it will draw: into the HDR chain's buffer where the chain runs, to the canvas where it
 * does not (scene/Post.tsx); the shadow casters' too where the tier draws a shadow map. Then it starts the frame loop
 * and reports the first frame drawn, so the preloader and the scripts know the scene is ready.
 */
export function Readiness({ chain }: { chain: boolean }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const setFrameloop = useThree((state) => state.setFrameloop);
  const framesSinceCompiled = useRef(-1);

  useEffect(() => {
    let cancelled = false;
    mark("compile starts");
    const compiled: Promise<unknown>[] = [chain ? compileUnderTarget(gl, scene, camera, scene) : gl.compileAsync(scene, camera)];
    if (tiers[store.tier].shadowMapSize > 0) compiled.push(compileShadowCasters(gl, scene, camera));
    mark("compile asked");
    Promise.all(compiled).then(
      () => {
        if (cancelled) return;
        markLoaded("shaders");
        framesSinceCompiled.current = 0;
        setFrameloop("always");
      },
      () => markSceneFailed(),
    );
    return () => {
      cancelled = true;
    };
  }, [chain, gl, scene, camera, setFrameloop]);

  useFrame(() => {
    if (framesSinceCompiled.current < 0) return;
    framesSinceCompiled.current += 1;
    // The frame after the one in which compilation finished: that one has been drawn.
    if (framesSinceCompiled.current === 2) markLoaded("frame");
  });

  return null;
}
