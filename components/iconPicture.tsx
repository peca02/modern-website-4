import { ImageResponse } from "next/og";
import { flarePath, flareSquare } from "@/components/FlareMark";
import { palette } from "@/lib/palette";

/** The site's icon (docs/ART_DIRECTION.md, Site-wide elements): the flare mark in the accent on night-water, as tall as this share of the square. */
export function iconPicture(side: number, share: number): ImageResponse {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", backgroundColor: palette.nightWater }}>
        <svg width={side} height={side} viewBox={flareSquare(share)}>
          <path d={flarePath} fill={palette.light} />
        </svg>
      </div>
    ),
    { width: side, height: side },
  );
}
