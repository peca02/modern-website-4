"use client";

import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";

const PerfReadout = dynamic(() => import("@/components/PerfReadout").then((module) => module.PerfReadout), { ssr: false });

const never = () => () => {};
const asked = () => new URLSearchParams(window.location.search).has("perf");

/** The measurement build's readout (temporary, phase 6b, step 6), loaded and shown only with ?perf in the URL. */
export function PerfLayer() {
  return useSyncExternalStore(never, asked, () => false) ? <PerfReadout /> : null;
}
