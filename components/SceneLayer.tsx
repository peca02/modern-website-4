"use client";

import dynamic from "next/dynamic";
import { interlude } from "@/lib/perf";
import { markLoaded, markSceneFailed } from "@/lib/loadClock";

const NoScene = () => null;

const Scene = dynamic(
  () =>
    new Promise((resolve) => setTimeout(resolve, interlude)).then(() => import("@/scene/Scene")).then(
      (module) => {
        markLoaded("code");
        return module.Scene;
      },
      () => {
        markSceneFailed();
        return NoScene;
      },
    ),
  { ssr: false },
);

/** The fixed, decorative canvas layer behind the DOM, outside the smooth-scroll wrapper; shown once the scene is ready. */
export function SceneLayer() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 opacity-0 scene-live:opacity-100">
      <Scene />
    </div>
  );
}
