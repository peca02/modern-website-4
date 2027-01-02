"use client";

import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { markLoaded, markSceneFailed } from "@/lib/loadClock";
import { lowerTier, runsChain, tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { Anchors } from "@/scene/Anchors";
import { Director } from "@/scene/Director";
import { Post } from "@/scene/Post";
import { Readiness } from "@/scene/Readiness";
import { Bed } from "@/scene/reef/Bed";
import { Cap } from "@/scene/reef/Cap";
import { Courses } from "@/scene/tower/Courses";
import { Crane } from "@/scene/tower/Crane";
import { Dust } from "@/scene/tower/Dust";
import { Floors } from "@/scene/tower/Floors";
import { Furniture } from "@/scene/tower/Furniture";
import { Beams } from "@/scene/lantern/Beams";
import { Flash } from "@/scene/lantern/Flash";
import { Lantern } from "@/scene/lantern/Lantern";
import { Lamp } from "@/scene/lantern/Lamp";
import { Lens } from "@/scene/lantern/Lens";
import { ShaftIron } from "@/scene/tower/ShaftIron";
import { Weight } from "@/scene/tower/Weight";
import { Reef } from "@/scene/reef/Reef";
import { SeaLights } from "@/scene/ship/SeaLights";
import { Ship } from "@/scene/ship/Ship";
import { Spray } from "@/scene/ship/Spray";
import { Silhouettes } from "@/scene/ship/Silhouettes";
import { Sea } from "@/scene/sea/Sea";
import { Sky } from "@/scene/sky/Sky";
import { toneMapping } from "@/scene/sky/toneMapping";
import { Rain } from "@/scene/storm/Rain";
import { Spindrift } from "@/scene/storm/Spindrift";
import { StormSpray } from "@/scene/storm/StormSpray";
import { WallWater } from "@/scene/storm/WallWater";
import { Works } from "@/scene/Works";
import type { TierName } from "@/types/quality";
import { noiseFromTable } from "@/lib/lighthouse/noise";
import { bindNoiseTable } from "@/scene/noiseTable";

const address = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
const noAntialias = address.get("aa") === "0";
const forcedDpr = Number(address.get("dpr") ?? 0);

function hasWebGL2(): boolean {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

/**
 * The one canvas: opaque, full viewport, behind the DOM, mounted whole from the start. It draws nothing
 * until Readiness has compiled every shader, then runs every frame, through the HDR chain where the starting tier
 * runs it (scene/Post.tsx).
 */
export function Scene() {
  const [supported] = useState(hasWebGL2);
  const [tier, setTier] = useState<TierName>(store.tier);
  const [chain] = useState(() => runsChain(store.tier));

  useEffect(() => {
    if (!supported) markSceneFailed();
  }, [supported]);

  if (!supported) return null;

  const lower = () => {
    if (store.tierForced) return;
    const next = lowerTier(store.tier);
    if (!next) return;
    store.tier = next;
    document.documentElement.dataset.tier = next;
    setTier(next);
  };

  return (
    <Canvas
      dpr={forcedDpr > 0 ? Math.min(forcedDpr, window.devicePixelRatio) : [1, tiers[tier].maxDpr]}
      gl={{
        // With the chain the scene antialiases in its buffer (scene/Post.tsx), and the canvas only takes its output.
        antialias: !chain && !noAntialias,
        alpha: false,
        stencil: true,
        powerPreference: "high-performance",
        toneMapping: toneMapping.operator,
        toneMappingExposure: toneMapping.exposure,
      }}
      camera={{ fov: 32, near: 0.1, far: 30000, position: [0, 3.5, 26] }}
      shadows="percentage"
      frameloop="never"
      onCreated={(root) => {
        const { gl } = root;
        Object.assign(window, { __root: root, __store: store });
        if (noiseFromTable) bindNoiseTable(gl.getContext());
        markLoaded("context");
        // The section cuts through materials' own clipping planes (scene/section.ts).
        gl.localClippingEnabled = true;
        // A shader that fails to compile would leave its part undrawn while the scene still reports ready.
        gl.debug.onShaderError = (context, program, vertexShader, fragmentShader) => {
          console.error(
            "A scene shader failed to compile",
            context.getProgramInfoLog(program),
            context.getShaderInfoLog(vertexShader),
            context.getShaderInfoLog(fragmentShader),
          );
          markSceneFailed();
        };
        gl.domElement.addEventListener("webglcontextlost", (event) => {
          event.preventDefault();
          markSceneFailed();
        });
      }}
    >
      <PerformanceMonitor onDecline={lower} />
      <Director />
      <Anchors />
      <Sky />
      <Sea />
      <Works>
        <Reef />
        <Bed />
        <Cap />
        <Courses />
        <ShaftIron />
        <Floors />
        <Furniture />
        <Lantern />
        <Lens />
        <Lamp />
        <Weight />
        <Crane />
        <Dust />
      </Works>
      <Beams chain={chain} />
      <Flash chain={chain} />
      <Ship />
      <Spray />
      <WallWater />
      <Spindrift />
      <StormSpray />
      <Rain />
      <Silhouettes />
      <SeaLights />
      <Post chain={chain} />
      <Readiness />
    </Canvas>
  );
}
