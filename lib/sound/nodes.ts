/** Decibels at and under which a level is no sound at all. */
export const silent = -80;

/** The gain of a level in decibels. */
export function gainOf(decibels: number): number {
  return decibels <= silent ? 0 : 10 ** (decibels / 20);
}

export function gainNode(context: BaseAudioContext, gain: number): GainNode {
  const node = context.createGain();
  node.gain.value = gain;
  return node;
}

/**
 * A filter whose frequency moves slowly, so its coefficients are worked out once a block where the browser lets one say so:
 * sample by sample they cost more than the filter itself. For lowpass and highpass, `q` is the resonance in decibels (−3: none).
 */
export function filterNode(context: BaseAudioContext, type: BiquadFilterType, frequency: number, q: number): BiquadFilterNode {
  const node = context.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  for (const param of [node.frequency, node.detune, node.Q, node.gain]) {
    if ("automationRate" in param) param.automationRate = "k-rate";
  }
  return node;
}

export function panNode(context: BaseAudioContext, pan: number): StereoPannerNode {
  const node = context.createStereoPanner();
  node.pan.value = pan;
  return node;
}

/** Connects each node to the next. */
export function chain(...nodes: readonly AudioNode[]): void {
  nodes.forEach((node, i) => {
    const next = nodes[i + 1];
    if (next) node.connect(next);
  });
}

/** Lets a control signal, times `depth`, move a param round its own value. */
export function drive(context: BaseAudioContext, control: AudioNode, depth: number, param: AudioParam, output = 0): GainNode {
  const node = gainNode(context, depth);
  control.connect(node, output);
  node.connect(param);
  return node;
}

/** The smallest change of a target worth an automation event, as a share of it: about 0.03 dB. */
const worth = 0.004;

/** Eases a param toward its target, and only when the target has really moved, so the list of its events does not grow. */
export type Follower = (target: number, now: number, atOnce: boolean) => void;

export function follower(param: AudioParam, seconds: number): Follower {
  let last = Number.NaN;
  return (target, now, atOnce) => {
    if (atOnce ? target === last : Math.abs(target - last) <= worth * Math.max(Math.abs(target), Math.abs(last))) return;
    if (atOnce) param.setValueAtTime(target, now);
    else param.setTargetAtTime(target, now, seconds);
    last = target;
  };
}

/** Time constants a level needs to be lost under everything else (−95 dB); then its sources are let go. */
const restsAfter = 11;

/** A follower that takes the sources off a part whose level is 0, so a layer that is not heard costs next to nothing. */
export function gated(param: AudioParam, seconds: number, connect: () => void, disconnect: () => void): Follower {
  const ease = follower(param, seconds);
  let connected = false;
  let restsAt = 0;
  return (target, now, atOnce) => {
    ease(target, now, atOnce);
    if (target > 0) {
      restsAt = Number.POSITIVE_INFINITY;
      if (!connected) connect();
      connected = true;
      return;
    }
    if (!connected) return;
    if (restsAt === Number.POSITIVE_INFINITY) restsAt = atOnce ? now : now + restsAfter * seconds;
    if (now < restsAt) return;
    param.setValueAtTime(0, now);
    disconnect();
    connected = false;
  };
}
