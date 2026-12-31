import { CursorRing } from "@/components/CursorRing";
import { FlareMark } from "@/components/FlareMark";
import { placeClass, places, toneClass } from "@/components/Scrim";
import { scrimTones } from "@/lib/beats";
import { hero } from "@/lib/content";

/**
 * One of everything the page draws in a way of its own, for the preloader's rehearsal (lib/rehearsal.ts): texts that fade
 * and change their size, the flare on its way, the scrims, a label's line and dot, the scale's fill, the crank's dial, the
 * shade behind a text, a button under the pointer and the cursor's ring.
 * It lies under the preloader's ground, which hides it, and all of it inside the frame: what is outside is never drawn.
 */
export function Rehearsal() {
  return (
    <div data-rehearsal="" className="absolute inset-0 overflow-hidden">
      {places.flatMap((place) => scrimTones.map((tone) => <div key={`${place}-${tone}`} data-rehearse="fades" className={`absolute inset-0 ${placeClass[place]} ${toneClass[tone]}`} />))}
      <div data-rehearse="fades" className="absolute inset-0 bg-page" />
      <div className="absolute inset-0 flex flex-wrap content-start gap-4 pl-32">
        <span data-rehearse="moves" className="type-display w-max">
          {hero.wordmark}
        </span>
        <span data-rehearse="moves fades" className="type-log w-max">
          {hero.wordmark}
        </span>
        <span data-rehearse="moves" className="w-max">
          <FlareMark className="h-20 w-auto fill-light" />
        </span>
        <div data-rehearse="fades" className="flex flex-wrap gap-4">
          <span className="type-title">{hero.wordmark}</span>
          <span className="type-body">{hero.wordmark}</span>
          <span className="type-reading">{hero.wordmark}</span>
          <span className="type-ui border border-current px-3">{hero.wordmark}</span>
          <FlareMark className="h-5 w-auto fill-light" />
        </div>
        <span className="type-ui border border-current px-3 py-2.5 inset-ring-1">{hero.wordmark}</span>
        <div data-rehearse="fades moves" className="relative h-12 w-px bg-current">
          <span className="absolute size-1.5 -translate-1/2 rounded-full bg-current" />
        </div>
        <span className="relative h-20 w-2 border border-current">
          <span data-rehearse="fills" className="absolute inset-0 origin-top bg-current" />
        </span>
        <div data-rehearse="fades" className="flex gap-4">
          <div className="relative size-28 border border-current">
            <svg viewBox="0 0 112 112" className="absolute inset-0 size-full overflow-visible">
              <path d="M56 56V12A44 44 0 0 1 100 56Z" className="fill-light" />
              <circle cx="56" cy="56" r="44" vectorEffect="non-scaling-stroke" className="fill-none stroke-current stroke-1" />
              <line x1="56" y1="56" x2="56" y2="12" vectorEffect="non-scaling-stroke" transform="rotate(37 56 56)" className="stroke-current stroke-2" />
            </svg>
          </div>
        </div>
        <div data-rehearse="glides fades" className="size-12 will-change-transform">
          <CursorRing />
        </div>
        <div data-rehearse="fades">
          <p className="type-body shade-text">{hero.wordmark}</p>
        </div>
      </div>
    </div>
  );
}
