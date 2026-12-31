import { createBreak } from "./break.ts";
import { createFlame } from "./flame.ts";
import { createFlash } from "./flash.ts";
import { createShipHorn } from "./horns.ts";
import { createLevels, levelsAt } from "./levels.ts";
import { createLoops } from "./loops.ts";
import { createMaster } from "./master.ts";
import { gainNode } from "./nodes.ts";
import { createParts } from "./part.ts";
import { createRain } from "./rain.ts";
import { createRoom } from "./room.ts";
import { createSea } from "./sea.ts";
import { createStage } from "./stage.ts";
import { createStones } from "./stone.ts";
import { createTicks } from "./tick.ts";
import { layerIds, type Layer, type SoundEvent, type SoundId, type SoundState } from "./types.ts";
import { createWind } from "./wind.ts";

export { soundIds, type SoundEvent, type SoundId, type SoundState } from "./types.ts";

export type SoundEngine = {
  /** Follows the state; called on every animation frame. The first call takes its levels at once, later ones ease. */
  follow(state: SoundState): void;
  play(event: SoundEvent): void;
  /** Eases everything on or off (one gain in front of the limiter) and returns the seconds it takes. Starts off. */
  turn(on: boolean): number;
  /** Lets everything that rings from an event die within a few tenths of a second (the page jumped elsewhere). */
  hush(): void;
  /** One sound's fader, 1 as designed; for the check and the owner's listening page. */
  fade(id: SoundId, gain: number): void;
  dispose(): void;
};

/**
 * The site's sound (docs/ART_DIRECTION.md, Site-wide elements), all of it synthesized. The ambience runs in the audio
 * graph alone: noises and slow curves in loops, whose levels follow the story; an event builds its few nodes and lets
 * them go. How each sound is voiced is in voicing.ts.
 */
export function createSoundEngine(context: BaseAudioContext): SoundEngine {
  const master = createMaster(context);
  const loops = createLoops(context);
  const makers = { sea: createSea, wind: createWind, room: createRoom, rain: createRain } as const;
  const beds = layerIds.map((id) => {
    const fader = gainNode(context, 1);
    fader.connect(master.input);
    const layer: Layer = makers[id](context, loops, fader);
    return { id, fader, layer };
  });
  const stage = createStage(context, master.input);
  const instruments = {
    stone: createStones(context),
    part: createParts(context),
    tick: createTicks(context),
    flame: createFlame(context, loops),
    flash: createFlash(context),
    shipHorn: createShipHorn(context),
    break: createBreak(context, loops),
  } as const;

  /** What the events play is worked out ahead, one buffer a frame, so neither the click nor the first event waits for it. */
  const ahead: (() => void)[] = [
    ...beds.flatMap(({ layer }) => layer.prepare),
    ...instruments.stone.prepare,
    ...instruments.tick.prepare,
    ...instruments.part.prepare,
    ...instruments.break.prepare,
    ...instruments.flash.prepare,
    ...instruments.shipHorn.prepare,
    ...stage.prepare,
  ];
  let prepared = 0;
  const levels = createLevels();
  let fresh = true;

  return {
    follow(state) {
      const now = context.currentTime;
      const atOnce = fresh || master.muted(now);
      levelsAt(state, levels);
      for (const { layer } of beds) layer.follow(levels, now, atOnce);
      if (!fresh && prepared < ahead.length) {
        ahead[prepared]?.();
        prepared += 1;
      }
      fresh = false;
    },
    play(event) {
      if (master.muted(context.currentTime)) return;
      switch (event.kind) {
        case "stone":
          return instruments.stone.play(event, stage);
        case "part":
          return instruments.part.play(event, stage);
        case "tick":
          return instruments.tick.play(event, stage);
        case "flame":
          return instruments.flame.play(event, stage);
        case "flash":
          return instruments.flash.play(event, stage);
        case "shipHorn":
          return instruments.shipHorn.play(event, stage);
        case "break":
          return instruments.break.play(event, stage);
      }
    },
    turn(on) {
      // After a silence the levels are taken at once again: the story may stand anywhere by now.
      if (on && master.muted(context.currentTime)) fresh = true;
      return master.turn(on);
    },
    hush: stage.hush,
    fade(id, gain) {
      const bed = beds.find((entry) => entry.id === id);
      if (bed) bed.fader.gain.setTargetAtTime(gain, context.currentTime, 0.03);
      else stage.fade(id, gain);
    },
    dispose() {
      stage.hush();
      for (const node of master.nodes) node.disconnect();
      for (const source of loops.started) source.stop();
    },
  };
}
