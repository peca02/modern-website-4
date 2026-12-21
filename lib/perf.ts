/**
 * Temporary (phase 6b, step 6.1; removed in step 6.9): the measurement build. Switches in the URL turn on one candidate
 * for a cheaper HDR chain at a time, each defaulting to the site as it is, and `?perf` shows a readout of the frame rate
 * (components/PerfReadout.tsx); `?perf=run` measures every candidate by itself and lists the results.
 */
export type PerfSwitches = {
  /** `chain=off`: a High or Medium start drawn through the canvas, as before phase 6b. */
  chain: boolean;
  /** `order=front`: the tower before the reef, the sea and the sky (step 6.5). */
  order: "back" | "front";
  /** `buffer=8bit`: an 8-bit sRGB scene buffer instead of the half-float one (step 6.6). */
  buffer: "half-float" | "8bit";
  /** `samples=2`: the scene buffer's multisampling (step 6.8). */
  samples: number;
  /** `dpr=1`: a lower cap on the device pixel ratio (step 6.8). */
  dpr: number;
};

export const defaultSwitches: Readonly<PerfSwitches> = {
  chain: true,
  order: "back",
  buffer: "half-float",
  samples: 4,
  dpr: Number.POSITIVE_INFINITY,
};

export function readSwitches(params: URLSearchParams): PerfSwitches {
  const dpr = Number.parseFloat(params.get("dpr") ?? "");
  return {
    chain: params.get("chain") !== "off",
    order: params.get("order") === "front" ? "front" : "back",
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

/** Steps 6.5 and 6.6 at once. */
const together = "order=front&buffer=8bit";

/** What `?perf=run` measures, in order: today's site first and last on High, so the two show how steady the numbers are. */
export function perfRuns(devicePixelRatio: number): readonly string[] {
  return [
    "tier=high",
    "tier=high&chain=off",
    "tier=high&order=front",
    "tier=high&buffer=8bit",
    `tier=high&${together}`,
    "tier=high&samples=2",
    ...(devicePixelRatio > 1.5 ? ["tier=high&dpr=1.5"] : []),
    "tier=high",
    "tier=medium",
    "tier=medium&chain=off",
    `tier=medium&${together}`,
    "tier=low",
  ];
}

/** Where `?perf=run` measures: the section open while the tower is built, the climb, First light's zoom on the weight. */
export const perfPlaces = [
  { name: "Courses", story: 2.62 },
  { name: "The climb", story: 6.4 },
  { name: "First light", story: 8.2 },
] as const;
