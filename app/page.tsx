import { Blocks } from "@/components/Blocks";
import { Chapter, type Placement } from "@/components/Chapter";
import { Hero } from "@/components/Hero";
import { SceneLayer } from "@/components/SceneLayer";
import { ScrollStage } from "@/components/ScrollStage";
import { StoreSync } from "@/components/StoreSync";
import { chapterIds, type ChapterId } from "@/lib/beats";
import { chapters } from "@/lib/content";

const placements: Partial<Readonly<Record<ChapterId, Placement>>> = {
  climb: "centre",
  landfall: "bottom",
  holdfast: "closing",
};

export default function Home() {
  return (
    <>
      <StoreSync />
      <SceneLayer />
      <ScrollStage>
        <main>
          <Chapter id="low-water">
            <Hero />
          </Chapter>
          {chapterIds.slice(1).map((id) => (
            <Chapter key={id} id={id} placement={placements[id]}>
              <h2 id={`${id}-title`} className="type-display">
                {chapters[id].title}
              </h2>
              <Blocks blocks={chapters[id].blocks} />
            </Chapter>
          ))}
        </main>
      </ScrollStage>
    </>
  );
}
