import type { IUniform } from "three";
import { seaState, tide } from "@/lib/beats";
import { highestCrest } from "@/lib/lighthouse/sea";
import { tideHeight } from "@/lib/lighthouse/tide";
import { store } from "@/lib/store";
import { createStorm, stormAt } from "@/scene/direction";

/** The trial's switches; each leaves the picture as it is. */
export const trial = { baked: false, under: false, cut: false, joints: false };
if (typeof window !== "undefined") Object.assign(window, { __trial: trial });

export const trialUniforms = {
  uBaked: { value: false },
  uNeverLower: { value: -1e3 },
  uPlainJoints: { value: false },
} satisfies Record<string, IUniform>;

const storm = createStorm();

export function updateTrial(): void {
  const { position } = store.story;
  trialUniforms.uBaked.value = trial.baked;
  trialUniforms.uPlainJoints.value = trial.joints;
  trialUniforms.uNeverLower.value = trial.under ? tideHeight(tide(position)) - highestCrest(seaState(position), stormAt(position, storm).sea) - 0.05 : -1e3;
}
