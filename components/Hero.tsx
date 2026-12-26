import { TideReading } from "@/components/TideReading";
import { hero } from "@/lib/content";

/** Chapter 1's heading: the wordmark and the story line, the page's one h1, over the tide's live reading. */
export function Hero() {
  return (
    <>
      <h1 id="low-water-title" className="flex flex-col gap-6">
        <span data-text="course" className="type-display">{hero.wordmark}</span>
        <span data-text="course" className="type-title max-w-measure">{hero.line}</span>
      </h1>
      <TideReading />
    </>
  );
}
