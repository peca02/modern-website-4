import type { Loops } from "./loops.ts";
import { chain, drive, filterNode, follower, gainNode, gainOf, gated } from "./nodes.ts";
import type { Layer } from "./types.ts";
import { following, room as look } from "./voicing.ts";

const unit = gainOf(22.9);

/** The still air of the stone shaft: dull noise with the room's own resonances. */
export function createRoom(context: BaseAudioContext, loops: Loops, out: AudioNode): Layer {
  const level = gainNode(context, 0);
  level.connect(out);
  const input = gainNode(context, unit);
  const breath = gainOf(look.breath) - 1;
  const middle: GainNode[] = [];
  look.resonances.forEach(([frequency, q, share], i) => {
    const tone = filterNode(context, "bandpass", frequency, q);
    const gain = gainNode(context, share);
    chain(input, tone, gain, level);
    drive(context, loops.wander, share * breath, gain.gain, i);
    if (i >= 2) middle.push(gain);
  });
  const still = filterNode(context, "lowpass", look.still.tone, -3);
  const stillShare = gainNode(context, look.still.share);
  chain(input, still, stillShare, level);
  // Furniture and boards take the middle: the upper resonances and the air give way, the low ones stay.
  const eases = [...middle, stillShare].map((node) => ({ share: node.gain.value, ease: follower(node.gain, following.tone) }));
  const ease = gated(
    level.gain,
    following.level,
    () => loops.pink.connect(input),
    () => loops.pink.disconnect(input),
  );
  return {
    prepare: [],
    follow({ room }, now, atOnce) {
      ease(room.level, now, atOnce);
      const kept = 1 - room.warmth * (1 - gainOf(look.warmer));
      for (const { share, ease: toShare } of eases) toShare(share * kept, now, atOnce);
    },
  };
}
