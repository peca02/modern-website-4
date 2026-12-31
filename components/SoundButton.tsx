"use client";

import { useState } from "react";
import { chartButton } from "@/components/chartBox";
import { header } from "@/lib/content";
import { setSound } from "@/lib/sound/player";

/**
 * Turns the sound on and off (docs/ART_DIRECTION.md, Site-wide elements; lib/sound/player.ts): off on every new visit, its
 * label giving the state it is in. Both labels keep their room, so nothing beside it moves when they change.
 */
export function SoundButton() {
  const [on, setOn] = useState(false);
  const turn = () => {
    setOn(!on);
    setSound(!on);
  };
  return (
    <button type="button" aria-pressed={on} data-sound="" data-header-element="" onClick={turn} className={`${chartButton} pointer-events-auto grid`}>
      <span className={`col-start-1 row-start-1 ${on ? "invisible" : ""}`}>{header.soundOff}</span>
      <span className={`col-start-1 row-start-1 ${on ? "" : "invisible"}`}>{header.soundOn}</span>
    </button>
  );
}
