import { Vector4, type IUniform } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { breakCount, breaksAt, createBreaks, stormWind } from "@/lib/lighthouse/storm";
import { tideHeight } from "@/lib/lighthouse/tide";
import { store } from "@/lib/store";
import { createStorm, stormAt, stormTime } from "@/scene/direction";

/**
 * The storm's breaks as this frame shows them (lib/lighthouse/storm.ts), the newest first, for everything a wave throws
 * when it strikes the tower: the spray (scene/storm/StormSpray.tsx), the water on the wall (scene/storm/WallWater.tsx) and the
 * white water it leaves on the sea (scene/sea/Sea.tsx).
 */
export const breakUniforms = {
  /** Seconds since the crest stood at the strike, its throw in metres a second, how much of a break it is and its own number, 0 to 1. */
  uBreaks: { value: Array.from({ length: breakCount }, () => new Vector4(1e3, 0, 0, 0)) },
  /** How high each crest stood, metres above chart datum. */
  uBreakTops: { value: new Float32Array(breakCount) },
} satisfies Record<string, IUniform>;

const breaks = createBreaks();
const storm = createStorm();

/** The golden ratio's fraction, whose multiples spread evenly: neighbouring breaks get numbers far apart. */
const golden = 0.618034;

/** Written once a frame by the Director. A break grows and falls with the storm's sea; without it nothing is searched. */
export function updateBreaks(): void {
  const { position } = store.story;
  const { sea } = stormAt(position, storm);
  if (sea <= 0) {
    breakUniforms.uBreaks.value.forEach((entry) => entry.setZ(0));
    return;
  }
  const still = tideHeight(store.tide);
  breaksAt(stormTime(position, store.clock.time, store.motion === "still"), breaks).forEach((entry, k) => {
    const number = entry.id * golden;
    breakUniforms.uBreaks.value[k]?.set(entry.age, entry.speed * Math.sqrt(sea), entry.strength * sea, number - Math.floor(number));
    breakUniforms.uBreakTops.value[k] = still + entry.height * sea;
  });
}

/**
 * breakWash(p): how much of the white water that the last breaks leave on the sea lies at a point of it, 0 to 1, for
 * scene/sea/Sea.tsx: churned round the tower where the wave struck, then carried on down the wind in a lane that widens
 * and thins until the next one. No noise of its own: the storm's foam tears it.
 */
export const breakWashGlsl = /* glsl */ `
uniform vec4 uBreaks[${breakCount}];

float breakWash(vec2 p) {
  const vec2 wind = vec2(${float(stormWind.x)}, ${float(stormWind.z)});
  float along = dot(p, wind);
  float across = abs(dot(p, vec2(-wind.y, wind.x)));
  if (along < -24.0 || along > 90.0 || across > 48.0) return 0.0;
  float wash = 0.0;
  for (int k = 0; k < ${breakCount}; k++) {
    float age = uBreaks[k].x;
    if (uBreaks[k].z <= 0.0 || age > 24.0) continue;
    float reach = 6.0 + 72.0 * (1.0 - exp(-age / 7.0));
    float lane = 11.0 + 0.32 * max(along, 0.0);
    float white = uBreaks[k].z * smoothstep(0.0, 0.8, age) * exp(-age / 7.0);
    white *= smoothstep(reach, reach - 16.0, along) * smoothstep(-24.0, -10.0, along) * (1.0 - smoothstep(0.55, 1.0, across / lane));
    wash = max(wash, white);
  }
  return wash;
}
`;
