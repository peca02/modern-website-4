"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { mark, markFinished, perf } from "@/lib/perf";

/** Temporary (lib/perf.ts): the moment React reaches this place in the scene, so what stands before it has been built. */
export function Mark({ name }: Readonly<{ name: string }>) {
  mark(name);
  return null;
}

/** Temporary (lib/perf.ts): when the first two frames were asked for and when the GPU had drawn them. */
export function PerfFrames() {
  const setFrameloop = useThree((state) => state.setFrameloop);
  const gl = useThree((state) => state.gl);
  const frames = useRef(0);

  useEffect(() => {
    perf.rest = (rests) => setFrameloop(rests ? "never" : "always");
  }, [setFrameloop]);

  useFrame(() => {
    frames.current += 1;
    if (frames.current > 2) return;
    mark(`frame ${frames.current} asked`);
    const context = gl.getContext();
    if (context instanceof WebGL2RenderingContext) markFinished(context, `frame ${frames.current} drawn`);
  }, 2);

  return null;
}
