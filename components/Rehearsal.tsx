import { FlareMark } from "@/components/FlareMark";
import { placeClass, places, toneClass } from "@/components/Scrim";
import { scrimTones } from "@/lib/beats";
import { hero } from "@/lib/content";

/**
 * One of everything the page draws in a way of its own, for the preloader's rehearsal (lib/rehearsal.ts): texts that fade
 * and change their size, the flare on its way, the scrims, a label's line and dot, the scale's fill and the crank's dial.
 * It lies under the preloader's ground, which hides it.
 */
export function Rehearsal() {
  return (
    <div data-rehearsal="" className="absolute inset-0 overflow-hidden">
      {places.flatMap((place) => scrimTones.map((tone) => <div key={`${place}-${tone}`} data-rehearse="fades" className={`absolute inset-0 ${placeClass[place]} ${toneClass[tone]}`} />))}
      <div data-rehearse="fades" className="absolute inset-0 bg-page" />
      <div className="absolute top-1/2 left-1/2 flex flex-col gap-4">
        <span data-rehearse="moves" className="type-display w-max">
          {hero.wordmark}
        </span>
        <span data-rehearse="moves fades" className="type-log w-max">
          {hero.wordmark}
        </span>
        <span data-rehearse="moves" className="w-max">
          <FlareMark className="h-20 w-auto fill-light" />
        </span>
        <div data-rehearse="fades" className="flex gap-4">
          <span className="type-title">{hero.wordmark}</span>
          <span className="type-body">{hero.wordmark}</span>
          <span className="type-reading">{hero.wordmark}</span>
          <span className="type-ui border border-current px-3">{hero.wordmark}</span>
          <FlareMark className="h-5 w-auto fill-light" />
        </div>
        <div data-rehearse="fades moves" className="relative h-12 w-px bg-current">
          <span className="absolute size-1.5 -translate-1/2 rounded-full bg-current" />
        </div>
        <span className="relative h-20 w-2 border border-current">
          <span data-rehearse="fills" className="absolute inset-0 origin-top bg-current" />
        </span>
        <svg data-rehearse="fades" viewBox="0 0 112 112" className="size-28 overflow-visible border border-current">
          <path d="M56 56V8A48 48 0 0 1 104 56Z" className="fill-light" />
          <circle cx="56" cy="56" r="48" vectorEffect="non-scaling-stroke" className="fill-none stroke-current stroke-1" />
          <line x1="56" y1="56" x2="90" y2="22" vectorEffect="non-scaling-stroke" className="stroke-current stroke-2" />
        </svg>
      </div>
    </div>
  );
}
