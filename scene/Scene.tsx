"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { markLoaded, markSceneFailed } from "@/lib/loadClock";
import { mark, perf, watchContext } from "@/lib/perf";
import { lowerTier, runsChain, tiers } from "@/lib/quality";
import { store } from "@/lib/store";
import { Anchors } from "@/scene/Anchors";
import { partNeeded } from "@/scene/direction";
import { Director } from "@/scene/Director";
import { Mark, PerfFrames } from "@/scene/PerfProbe";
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

function hasWebGL2(): boolean {
  try {
    mark("scene mounts");
    const found = document.createElement("canvas").getContext("webgl2") !== null;
    mark("WebGL test");
    return found;
  } catch {
    return false;
  }
}

/** What stands in it can show only from this story position on (scene/direction.ts partNeeded), so a first visit compiles it later. */
function Needed({ from, children }: Readonly<{ from: number; children: ReactNode }>) {
  return <group userData={{ needed: from }}>{children}</group>;
}

/**
 * The one canvas: opaque, full viewport, behind the DOM, mounted whole from the start. It draws nothing
 * until Readiness has compiled the shaders its place in the story needs, then runs every frame, through the HDR chain where the starting tier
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
    // While the rest of the scene is being compiled behind it, a slow frame says nothing about the tier.
    if (store.tierForced || store.parts.until < Infinity) return;
    const next = lowerTier(store.tier);
    if (!next) return;
    store.tier = next;
    document.documentElement.dataset.tier = next;
    setTier(next);
  };

  return (
    <Canvas
      dpr={[1, tiers[tier].maxDpr]}
      gl={{
        // With the chain the scene antialiases in its buffer (scene/Post.tsx), and the canvas only takes its output.
        antialias: !chain,
        alpha: false,
        stencil: true,
        powerPreference: "high-performance",
        toneMapping: toneMapping.operator,
        toneMappingExposure: toneMapping.exposure,
      }}
      camera={{ fov: 32, near: 0.1, far: 30000, position: [0, 3.5, 26] }}
      shadows="percentage"
      frameloop="never"
      onCreated={({ gl }) => {
        mark("scene attached");
        watchContext(gl.getContext());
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
      <Mark name="renderer" />
      <PerformanceMonitor onDecline={lower} />
      <Director />
      <Mark name="build Director" />
      <Anchors />
      <Mark name="build Anchors" />
      <Sky />
      <Mark name="build Sky" />
      <Sea />
      <Mark name="build Sea" />
      <Works>
        <Reef />
        <Mark name="build Reef" />
        <Needed from={partNeeded.foundation}>
          <Bed />
          <Mark name="build Bed" />
          <Cap />
          <Mark name="build Cap" />
          <Courses />
          <Mark name="build Courses" />
        </Needed>
        <Needed from={partNeeded.shaft}>
          <ShaftIron />
          <Mark name="build ShaftIron" />
        </Needed>
        <Needed from={partNeeded.rooms}>
          <Floors />
          <Mark name="build Floors" />
          <Furniture />
          <Mark name="build Furniture" />
        </Needed>
        <Needed from={partNeeded.lantern}>
          <Lantern />
          <Mark name="build Lantern" />
          <Lens />
          <Mark name="build Lens" />
          <Lamp />
          <Mark name="build Lamp" />
          <Weight />
          <Mark name="build Weight" />
        </Needed>
        <Needed from={partNeeded.foundation}>
          <Crane />
          <Mark name="build Crane" />
          <Dust />
          <Mark name="build Dust" />
        </Needed>
      </Works>
      <Needed from={partNeeded.light}>
        <Beams chain={chain} />
        <Mark name="build Beams" />
        <Flash chain={chain} />
        <Mark name="build Flash" />
      </Needed>
      <Needed from={partNeeded.landfall}>
        <Ship />
        <Mark name="build Ship" />
        <Spray />
        <Mark name="build Spray" />
      </Needed>
      <Needed from={partNeeded.storm}>
        <WallWater />
        <Mark name="build WallWater" />
        <Spindrift />
        <Mark name="build Spindrift" />
        <StormSpray />
        <Mark name="build StormSpray" />
        <Rain />
        <Mark name="build Rain" />
      </Needed>
      <Needed from={partNeeded.landfall}>
        <Silhouettes />
        <Mark name="build Silhouettes" />
        <SeaLights />
        <Mark name="build SeaLights" />
      </Needed>
      <Post chain={chain} />
      <Readiness chain={chain} />
      {perf.on && <PerfFrames />}
    </Canvas>
  );
}
