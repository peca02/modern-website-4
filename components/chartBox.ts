/** A chart box (docs/ART_DIRECTION.md, Site-wide elements): a 1 px line with square corners round a label. Its focus ring takes the text colour, since what stands behind the header changes. */
export const chartBox = "type-ui border border-current px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";

/** One that is pressed: its line thickens under the pointer, and a press sets it down 1 px. */
export const chartButton = `${chartBox} cursor-pointer hover:inset-ring-1 active:translate-y-px`;
