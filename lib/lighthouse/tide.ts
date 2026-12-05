/**
 * The vertical datum of the whole model: world y = 0 is chart datum, and every height is in metres above it.
 * The tide's timing is the 0–1 level of lib/beats.ts tide(); this file gives that level its metres.
 */

/** Mean low water springs and mean high water springs above chart datum. */
export const lowWater = 0.4;
export const highWater = 5.4;

/** Mean sea level above chart datum, about midway between the springs. */
export const meanSeaLevel = (lowWater + highWater) / 2;

/** The still-water level in metres above chart datum for a tide level (0 low water, 1 high water). */
export function tideHeight(level: number): number {
  return lowWater + (highWater - lowWater) * level;
}

/** The tide level (0–1) at which still water stands at this height. */
export function tideLevelAt(height: number): number {
  return (height - lowWater) / (highWater - lowWater);
}
