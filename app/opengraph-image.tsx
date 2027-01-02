import { ImageResponse } from "next/og";
import { shapesOf, type Pens } from "@/components/drawing/shapes";
import { flarePath, flareViewBox } from "@/components/FlareMark";
import { lightLabel, linkPicture, site } from "@/lib/content";
import { beside } from "@/lib/drawing/sheets";
import { notation } from "@/lib/light";
import { newsreaderFile } from "@/lib/newsreaderFile";
import { palette } from "@/lib/palette";

const light = lightLabel.full(notation);

export const alt = linkPicture.alt(light);
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The stretch of the tower's drawing the picture shows, in centimetres: the lantern and the rooms under it, cut by the picture's foot. */
const across = 3714;
const top = 5430;
const pixel = across / size.width;
const viewBox = [-beside * across, -top, across, size.height * pixel].join(" ");

/** Wider than on the page, those of the lens's rings the least, since a message shows the picture at half its size or less. */
const pens: Pens = { "pen-hair": 0.65 * pixel, "pen-fine": 1.2 * pixel, "pen-line": 1.8 * pixel, "pen-edge": 2.7 * pixel };

/** next/og does not kern, so the name is parted where Newsreader sets two of its letters closer, by these shares of its size. */
const pieces = site.name.split(/(?<=H)(?=o)|(?<=f)(?=a)/);
const closer = [0.0216, 0.0109];

/**
 * The picture a shared link shows (docs/ART_DIRECTION.md, Site-wide elements): the tower in section on the day page with
 * the wordmark and the light's notation, drawn while the site is built.
 */
export default async function LinkPicture() {
  const [roman, italic] = await Promise.all([
    newsreaderFile({ italic: false, opticalSize: 72, weight: 300 }),
    newsreaderFile({ italic: true, opticalSize: 34, weight: 500 }),
  ]);
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", backgroundColor: palette.seaFog, color: palette.chartInk, fontFamily: "Newsreader" }}>
        <svg {...size} viewBox={viewBox} strokeLinejoin="round" style={{ position: "absolute" }}>
          {shapesOf("tower", pens)}
          {shapesOf("weight-down", pens)}
        </svg>
        <div style={{ position: "absolute", left: 72, bottom: 64, display: "flex", flexDirection: "column" }}>
          <svg height={74} viewBox={flareViewBox}>
            <path d={flarePath} fill={palette.light} />
          </svg>
          <div style={{ display: "flex", marginTop: 26, fontSize: 112, lineHeight: 1, fontWeight: 300, letterSpacing: "-0.015em" }}>
            {pieces.map((piece, i) => (
              <span key={piece} style={{ marginRight: `${-(closer[i] ?? 0)}em` }}>
                {piece}
              </span>
            ))}
          </div>
          <div style={{ marginTop: 22, fontSize: 34, lineHeight: 1.4, fontStyle: "italic", fontWeight: 500, letterSpacing: "0.01em" }}>{light}</div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Newsreader", data: roman, style: "normal", weight: 300 },
        { name: "Newsreader", data: italic, style: "italic", weight: 500 },
      ],
    },
  );
}
