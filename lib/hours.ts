/** An hour of the story (lib/beats.ts timeOfDay, past 24 after midnight) as a clock gives it: 02:10. */
export function clockTime(hours: number): string {
  const minutes = Math.round(hours * 60) % (24 * 60);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}
