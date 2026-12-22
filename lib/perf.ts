/**
 * Temporary (phase 6b, step 6.1; removed in step 6.9): the measurement build. Switches in the URL turn on one candidate
 * for a cheaper HDR chain at a time, each defaulting to the site as it is, and `?perf` shows a readout of the frame rate
 * (components/PerfReadout.tsx); `?perf=run` measures every candidate by itself and lists the results.
 */
export type PerfSwitches = {
  /** `chain=off`: a High or Medium start drawn through the canvas, as before phase 6b. */
  chain: boolean;
  /** `buffer=8bit`: an 8-bit sRGB scene buffer instead of the half-float one (step 6.6). */
  buffer: "half-float" | "8bit";
  /** `samples=2`: the scene buffer's multisampling (step 6.8). */
  samples: number;
  /** `dpr=1`: a lower cap on the device pixel ratio (step 6.8). */
  dpr: number;
};

export const defaultSwitches: Readonly<PerfSwitches> = {
  chain: true,
  buffer: "half-float",
  samples: 4,
  dpr: Number.POSITIVE_INFINITY,
};

export function readSwitches(params: URLSearchParams): PerfSwitches {
  const dpr = Number.parseFloat(params.get("dpr") ?? "");
  return {
    chain: params.get("chain") !== "off",
    buffer: params.get("buffer") === "8bit" ? "8bit" : "half-float",
    samples: params.get("samples") === "2" ? 2 : defaultSwitches.samples,
    dpr: dpr >= 1 ? dpr : defaultSwitches.dpr,
  };
}

/** What the scene reports to the readout; it times its frames only while the readout is shown. */
export const perfFrames = {
  shown: false,
  chain: false,
  width: 0,
  height: 0,
  dpr: 1,
  gpu: "",
  /** Milliseconds per frame since the readout last took them: the scene's draw calls on the CPU, and the GPU's work. */
  cpuMs: [] as number[],
  gpuMs: [] as number[],
};

/** What `?perf=run` measures, in order: today's site twice on High and twice on Low, so the pairs show how steady the numbers are. */
export function perfRuns(devicePixelRatio: number): readonly string[] {
  return [
    "tier=high",
    "tier=high&buffer=8bit",
    "tier=high&samples=2",
    "tier=high&chain=off",
    ...(devicePixelRatio > 1.5 ? ["tier=high&dpr=1.5"] : []),
    "tier=high",
    "tier=medium",
    "tier=medium&chain=off",
    "tier=low",
    "tier=low",
  ];
}

/**
 * Where `?perf=run` measures: the section open while the tower is built, the climb, First light's zoom on the weight with
 * the lamp dark, and lit by the keeper (the beams, the depth resolved for them), its sweep ending before the winding is full.
 */
export const perfPlaces = [
  { name: "Courses", story: 2.62 },
  { name: "The climb", story: 6.4 },
  { name: "First light", story: 8.2 },
  { name: "Lamp lit", story: 8.55 },
] as const;
