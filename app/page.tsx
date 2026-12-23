import { AnchorLabels } from "@/components/AnchorLabels";
import { Blocks } from "@/components/Blocks";
import { CalmLine } from "@/components/CalmLine";
import { Chapter } from "@/components/Chapter";
import { CrankControl } from "@/components/CrankControl";
import { FirstLightTitle } from "@/components/FirstLightTitle";
import { Hero } from "@/components/Hero";
import { LandfallControl } from "@/components/LandfallControl";
import { LightLabel } from "@/components/LightLabel";
import { Readings } from "@/components/Readings";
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
      <AnchorLabels />
      <LightLabel />
      <ScrollStage>
        <main>
          <Chapter id="low-water">
            <Hero />
          </Chapter>
          {chapterIds.slice(1).map((id) => (
            <Chapter key={id} id={id}>
              {id === "first-light" ? (
                <FirstLightTitle id={`${id}-title`}>{chapters[id].title}</FirstLightTitle>
              ) : (
                <h2 id={`${id}-title`} className="type-display">
                  {chapters[id].title}
                </h2>
              )}
              {id === "holdfast" ? (
                <CalmLine>
                  <Blocks blocks={chapters[id].blocks} />
                </CalmLine>
              ) : (
                <Blocks blocks={chapters[id].blocks} />
              )}
              {id === "courses" && (
                <>
                  <Readings />
                  <StoneControl />
                </>
              )}
              {id === "first-light" && <CrankControl />}
              {id === "landfall" && <LandfallControl />}
            </Chapter>
          ))}
        </main>
        {/* Where phase 8's footer will stand: the last chapter leaves over a screen height, like every other. */}
        <div aria-hidden="true" className="h-svh" />
      </ScrollStage>
    </>
  );
}
