import { bakeEcho, createEcho, type Echo } from "./echo.ts";
import { lazily } from "./instrument.ts";
import { gainNode, gainOf } from "./nodes.ts";
import { eventKinds, type EventKind, type SoundId } from "./types.ts";
import { echo, master } from "./voicing.ts";

/** One sound of an event: a few nodes that start, end and let themselves go. */
export type Shot = {
  readonly now: number;
  /** Everything the shot plays runs into this. */
  readonly out: GainNode;
  /** A node of the shot's own, taken apart when it has ended. */
  own<Node extends AudioNode>(node: Node): Node;
  /** Plays a buffer from `at` until it ends or, given `until`, until then; `offset` seconds into it. */
  play(buffer: AudioBuffer, options: { at: number; until?: number; offset?: number; speed?: number; loop?: boolean }): AudioBufferSourceNode;
  /** Ends it early, over this many seconds. */
  release(seconds: number): void;
};

export type Stage = {
  readonly context: BaseAudioContext;
  /** Begins a shot; `echoed` in decibels, when the sea answers it. */
  begin(kind: EventKind, echoed?: number): Shot;
  /** Lets everything that rings die, the echo too. */
  hush(): void;
  fade(id: SoundId, gain: number): void;
  /** Works out the echo ahead of the first sound that needs it, a step at a time. */
  readonly prepare: readonly (() => void)[];
};

export function createStage(context: BaseAudioContext, out: AudioNode): Stage {
  const faders = new Map<SoundId, { readonly dry: GainNode; readonly wet: GainNode }>(
    eventKinds.map((kind) => {
      const dry = gainNode(context, 1);
      dry.connect(out);
      return [kind, { dry, wet: gainNode(context, 1) }] as const;
    }),
  );
  const live = new Set<Shot>();
  const impulse = lazily(() => bakeEcho(context));
  let answer: Echo | null = null;
  /** When the last sound the sea answers was begun; the echo is made anew by hush() only while it may still ring. */
  let answered = Number.NEGATIVE_INFINITY;

  const echoed = (): Echo => {
    if (!answer) {
      answer = createEcho(context, impulse(), out);
      for (const { wet } of faders.values()) wet.connect(answer.input);
    }
    return answer;
  };

  const fades = (param: AudioParam, now: number, seconds: number) => param.setTargetAtTime(0, now, seconds / 7);

  const shotOf = (to: (shot: GainNode) => readonly AudioNode[]): Shot => {
    const nodes: AudioNode[] = [];
    const sources: AudioBufferSourceNode[] = [];
    let playing = 0;
    const own = <Node extends AudioNode>(node: Node): Node => {
      nodes.push(node);
      return node;
    };
    const shot: Shot = {
      now: context.currentTime,
      out: own(gainNode(context, 1)),
      own,
      play(buffer, { at, until, offset = 0, speed = 1, loop = false }) {
        const source = own(context.createBufferSource());
        source.buffer = buffer;
        source.playbackRate.value = speed;
        source.loop = loop;
        source.start(at, offset);
        if (until !== undefined) source.stop(until);
        sources.push(source);
        playing += 1;
        source.onended = () => {
          playing -= 1;
          if (playing > 0) return;
          for (const node of nodes) node.disconnect();
          live.delete(shot);
        };
        return source;
      },
      release(seconds) {
        const now = context.currentTime;
        fades(shot.out.gain, now, seconds);
        for (const source of sources) source.stop(now + seconds);
      },
    };
    nodes.push(...to(shot.out));
    live.add(shot);
    return shot;
  };

  return {
    context,
    begin(kind, echoes) {
      return shotOf((shot) => {
        const fader = faders.get(kind);
        if (!fader) return [];
        shot.connect(fader.dry);
        if (echoes === undefined) return [];
        echoed();
        answered = context.currentTime;
        const send = gainNode(context, gainOf(echoes));
        shot.connect(send).connect(fader.wet);
        return [send];
      });
    },
    hush() {
      const now = context.currentTime;
      for (const shot of live) shot.release(master.hush);
      if (!answer || now > answered + 2 * echo.seconds) return;
      // The old echo fades out with what it still holds, and a new one stands ready for the next sound.
      const old = answer;
      answer = null;
      answered = Number.NEGATIVE_INFINITY;
      for (const { wet } of faders.values()) wet.disconnect();
      fades(old.out.gain, now, master.hush);
      const last = shotOf(() => old.nodes);
      const rest = context.createBuffer(1, 128, context.sampleRate);
      last.play(rest, { at: now, until: now + master.hush, loop: true });
      echoed();
    },
    fade(id, gain) {
      const fader = faders.get(id);
      if (!fader) return;
      for (const node of [fader.dry, fader.wet]) node.gain.setTargetAtTime(gain, context.currentTime, 0.03);
    },
    prepare: [impulse, echoed],
  };
}

/**
 * Runs a param through points of [seconds, value] from the moment `zero`: straight where it rises or ends at nothing, by a
 * constant share a second where it falls. Points already past are skipped: the param starts where it would stand now.
 */
export function shape(param: AudioParam, now: number, zero: number, points: readonly (readonly [seconds: number, value: number])[], scale = 1): void {
  let value = points[0]?.[1] ?? 0;
  const least = 1e-4;
  const next = points.findIndex(([seconds]) => zero + seconds > now);
  const [from, to] = [points[next - 1], points[next]];
  if (from && to) {
    const share = (now - zero - from[0]) / (to[0] - from[0]);
    value = from[1] + (to[1] - from[1]) * share;
  } else if (next < 0) value = points[points.length - 1]?.[1] ?? 0;
  param.setValueAtTime(Math.max(value * scale, 0), now);
  if (next < 0) return;
  let before = value;
  for (const [seconds, level] of points.slice(next)) {
    if (level < before && level > least && before > least) param.exponentialRampToValueAtTime(level * scale, zero + seconds);
    else param.linearRampToValueAtTime(level * scale, zero + seconds);
    before = level;
  }
}
