import { keyState, tide, type ChapterId } from "@/lib/beats";
import { seaLights } from "@/lib/light";
import { lens } from "@/lib/lighthouse/lantern";
import { tideHeight } from "@/lib/lighthouse/tide";
import { solidTop } from "@/lib/lighthouse/tower";
import { planLast, type PartId } from "@/lib/drawing/library";

/**
 * What each chapter's fallback drawing shows (docs/ART_DIRECTION.md, Variants, Fallback), put together from the library's
 * parts, and how it stands in its frame on a wide screen and on a portrait one.
 */

/**
 * A part at its place in metres, drawn smaller or larger there; `lit` lets the lamp burn in it; `on` keeps it to one screen
 * shape. What changes in First light and Landfall (components/drawing/DrawingLight.tsx): `lamp`, a part that shows only
 * while the lamp is lit, or only while it is dark, which the page as served leaves out; `seaLight`, which of Landfall's
 * lights it belongs to (lib/light.ts seaLights).
 */
export type Placed = {
  readonly part: PartId;
  readonly across?: number;
  readonly height?: number;
  readonly scale?: number;
  readonly lit?: boolean;
  readonly on?: "wide" | "portrait";
  readonly lamp?: "lit" | "dark";
  readonly seaLight?: number;
};

/**
 * Where a layer fades out on a wide screen: toward the text beside it (`text`), also before the chapter scale (`both`),
 * or downward, from the horizon and before the chapter scale (`offing`) or from under the calm sea's surface (`calm`). On portrait every layer fades at
 * its foot, toward the text below it; one that runs on under the frame fades only there (`foot`).
 */
export type Fade = "text" | "both" | "offing" | "calm" | "foot";
export type SheetLayer = { readonly fade?: Fade; readonly parts: readonly Placed[] };

/** On a wide screen the frame is the whole screen beside a text, and what stands over the text in Landfall and Holdfast. The metres of height it holds, the height at its middle, and where the tower's axis stands across it; `room`: metres that must find room across the screen, or the drawing is smaller. */
export type Frame = { readonly span: number; readonly middle: number; readonly axis: number; readonly room?: number };
export type Sheet = { readonly layers: readonly SheetLayer[]; readonly wide: Frame; readonly portrait: Frame };

/** Where the tower's axis stands across a wide frame beside a text; the picture of a shared link takes it too. */
export const beside = 0.69;
const centred = 0.5;
const whole = { wide: { span: 60, middle: 25, axis: beside }, portrait: { span: 62, middle: 23.6, axis: centred } } as const;

/** The sea at the chapter's key state, the reef before it. */
const sea = (chapter: ChapterId): Placed[] => {
  const height = tideHeight(tide(keyState[chapter] ?? 0));
  return [{ part: "sea-lines", height }, { part: "sea-surface", height }, { part: "rock" }];
};

const beams: Placed = { part: "beams", height: lens.focus };

/** How far Landfall's lights stand apart on each screen shape, from left to right in the order of seaLights. */
const apart = { wide: 4.6, portrait: 2.05 } as const;
const offing = (part: PartId, flashes = false): Placed[] =>
  (["wide", "portrait"] as const).flatMap((on) =>
    seaLights.map((_, k) => ({ part, on, across: (k - (seaLights.length - 1) / 2) * apart[on], ...(flashes && { seaLight: k }) })),
  );

/** In Courses the course from above stands over the work by this much on a wide screen; on portrait, where the drawing's row is low, beside it. */
const overWork = 1.9;
const besideWork = { work: 4.9, plan: -6.9, height: 8.2 } as const;
const moved = (parts: readonly Placed[], across: number): Placed[] => parts.map((placed) => ({ ...placed, across: (placed.across ?? 0) + across, on: "portrait" }));
const onWide = (parts: readonly Placed[]): Placed[] => parts.map((placed) => ({ ...placed, on: "wide" }));

export const sheets: Readonly<Record<ChapterId, Sheet>> = {
  "low-water": { layers: [{ fade: "text", parts: sea("low-water") }, { parts: [{ part: "tower" }] }], ...whole },
  foundation: {
    layers: [{ fade: "both", parts: sea("foundation") }, { parts: [{ part: "first-course" }, { part: "plan-first", height: 12.2 }] }],
    wide: { span: 22.6, middle: 8.3, axis: beside },
    portrait: { span: 23, middle: 8.2, axis: centred },
  },
  courses: {
    layers: [
      { fade: "both", parts: [...onWide(sea("courses")), ...moved(sea("courses"), besideWork.work)] },
      {
        parts: [
          ...onWide([{ part: "base" }, { part: "plan-last", height: solidTop + overWork + planLast.radius }]),
          ...moved([{ part: "base" }], besideWork.work),
          ...moved([{ part: "plan-last", height: besideWork.height }], besideWork.plan),
        ],
      },
    ],
    wide: { span: 24.5, middle: 11, axis: beside },
    portrait: { span: 14.8, middle: 6.2, axis: centred, room: 24.4 },
  },
  shaft: {
    layers: [{ fade: "text", parts: sea("shaft") }, { parts: [{ part: "shaft" }] }],
    wide: { span: 50, middle: 22.5, axis: beside },
    portrait: { span: 50, middle: 21, axis: centred },
  },
  rooms: {
    layers: [{ fade: "foot", parts: [{ part: "tower" }, { part: "weight-down" }] }],
    wide: { span: 23.6, middle: 34.6, axis: beside },
    portrait: { span: 23, middle: 34.4, axis: centred },
  },
  lantern: {
    layers: [{ fade: "foot", parts: [{ part: "tower" }, { part: "weight-down" }] }],
    wide: { span: 11.4, middle: 48.2, axis: beside },
    portrait: { span: 11.4, middle: 47.9, axis: centred },
  },
  climb: {
    layers: [{ fade: "foot", parts: [{ part: "tower" }, { part: "weight-down" }, { part: "way" }] }],
    wide: { span: 48, middle: 30, axis: beside },
    portrait: { span: 48, middle: 29.5, axis: centred },
  },
  night: {
    layers: [{ fade: "text", parts: [{ part: "stars" }, ...sea("night")] }, { parts: [{ part: "tower" }, { part: "weight-down" }] }],
    ...whole,
  },
  "first-light": {
    layers: [{ fade: "text", parts: [{ part: "stars" }, ...sea("first-light")] }, { parts: [{ ...beams, lamp: "lit" }, { part: "tower", lit: true }, { part: "weight-down", lamp: "dark" }, { part: "weight-up", lamp: "lit" }] }],
    ...whole,
  },
  landfall: {
    layers: [
      { fade: "offing", parts: [{ part: "offing" }, ...offing("far-streak", true), { part: "horizon" }] },
      { parts: [{ part: "stars", scale: 0.2 }, ...offing("far-tower"), ...offing("far-light", true)] },
    ],
    wide: { span: 5.9, middle: 1.65, axis: centred, room: 14.4 },
    portrait: { span: 6.4, middle: 0.9, axis: centred },
  },
  holdfast: {
    layers: [
      { parts: [{ part: "stars" }, beams, { part: "outside", lit: true }, { part: "sea-front", height: 3.7 }] },
      { fade: "calm", parts: [{ part: "sea-lines", height: 3.7 }] },
    ],
    wide: { span: 58.5, middle: 26.8, axis: centred },
    portrait: { span: 62, middle: 25, axis: centred },
  },
};
