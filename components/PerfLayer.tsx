"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { perf } from "@/lib/perf";

const PerfReadout = dynamic(() => import("@/components/PerfReadout").then((module) => module.PerfReadout), { ssr: false });

const never = () => () => {};

/** Temporary (lib/perf.ts): the measurement's readout, only with ?perf=run. */
export function PerfLayer() {
  return useSyncExternalStore(never, () => perf.on, () => false) ? <PerfReadout /> : null;
}
