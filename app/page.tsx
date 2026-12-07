import { Blocks } from "@/components/Blocks";
import { Chapter } from "@/components/Chapter";
import { Hero } from "@/components/Hero";
import { SceneLayer } from "@/components/SceneLayer";
import { ScrollStage } from "@/components/ScrollStage";
import { StoneControl } from "@/components/StoneControl";
import { StoreSync } from "@/components/StoreSync";
import { chapterIds } from "@/lib/beats";
import { chapters } from "@/lib/content";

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
            <Chapter key={id} id={id}>
              <h2 id={`${id}-title`} className="type-display">
                {chapters[id].title}
              </h2>
              <Blocks blocks={chapters[id].blocks} />
              {id === "courses" && <StoneControl />}
            </Chapter>
          ))}
        </main>
      </ScrollStage>
    </>
  );
}
