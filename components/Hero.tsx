import { hero } from "@/lib/content";

/** Chapter 1's heading: the wordmark and the story line, the page's one h1. */
export function Hero() {
  return (
    <>
      <h1 id="low-water-title" className="flex flex-col gap-6">
        <span className="type-display">{hero.wordmark}</span>
        <span className="type-title max-w-measure">{hero.line}</span>
      </h1>
      <p className="type-reading">{hero.reading}</p>
    </>
  );
}
