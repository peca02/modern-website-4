import { gradients, looks } from "@/components/drawing/looks";
import { library, type Layer, type Look } from "@/lib/drawing/library";
import { beamReach } from "@/lib/drawing/light";
import { fineScale } from "@/lib/drawing/trace";

export const partHref = (id: string) => `#drawing-${id}`;

const centimetres = (metres: number) => Math.round(metres * 100);

const urlOf = (gradient: string | undefined) => gradient && `url(#${gradient})`;

function attributesOf(look: Look) {
  const { fill, stroke, pen, opacity, fillLight, strokeLight } = looks[look];
  const className = [fill ?? (fillLight ? undefined : "fill-none"), stroke, pen, opacity].filter(Boolean).join(" ");
  return { className, fill: urlOf(fillLight), stroke: urlOf(strokeLight) };
}

function LayerOf({ layer }: Readonly<{ layer: Layer }>) {
  // An outline that other layers draw takes their pens, but not how a pen keeps its width, which is not inherited.
  const look = layer.look ? attributesOf(layer.look) : { className: "pen-steady" };
  if (layer.kind === "circle") return <circle {...look} cy={-centimetres(layer.height)} r={centimetres(layer.radius)} />;
  if (layer.kind === "path") return <path {...look} d={layer.path} transform={layer.fine ? `scale(${fineScale})` : undefined} />;
  return <use {...look} href={partHref(layer.part)} x={layer.across ? centimetres(layer.across) : undefined} transform={layer.mirrored ? "scale(-1 1)" : undefined} />;
}

/** The lamp's light dying away along a beam to the right of the axis, which its mirror image follows. */
function DyingLight({ id, stops }: Readonly<{ id: string; stops: readonly (readonly [offset: number, opacity: number])[] }>) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={200} x2={centimetres(beamReach)} y1={0} y2={0}>
      {stops.map(([offset, opacity]) => (
        <stop key={offset} offset={offset} stopOpacity={opacity} className="stop-lamp" />
      ))}
    </linearGradient>
  );
}

/**
 * The parts of every fallback drawing, once in the page (PROMPT.md §3.4); components/drawing/ChapterDrawing.tsx puts them
 * together. Where they show it takes no room, but is not display: none, under which gradients would not paint.
 */
export function DrawingLibrary() {
  return (
    <svg aria-hidden="true" focusable="false" className="absolute hidden size-0 drawn:block">
      <defs>
        <DyingLight id={gradients.beam} stops={[[0, 0.62], [0.3, 0.26], [1, 0]]} />
        <DyingLight id={gradients.ray} stops={[[0, 0.5], [0.85, 0]]} />
        <radialGradient id={gradients.halo}>
          <stop offset={0} stopOpacity={0.75} className="stop-lamp" />
          <stop offset={0.25} stopOpacity={0.28} className="stop-lamp" />
          <stop offset={1} stopOpacity={0} className="stop-lamp" />
        </radialGradient>
        {library.map(([id, layers]) => (
          <g key={id} id={partHref(id).slice(1)}>
            {layers.map((layer, i) => (
              <LayerOf key={i} layer={layer} />
            ))}
          </g>
        ))}
      </defs>
    </svg>
  );
}
