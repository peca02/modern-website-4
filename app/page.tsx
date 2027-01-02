import { AnchorLabels } from "@/components/AnchorLabels";
import { Chapter } from "@/components/Chapter";
import { ChapterTitle } from "@/components/ChapterTitle";
import { CrankControl } from "@/components/CrankControl";
import { Cursor } from "@/components/Cursor";
import { DrawingLight } from "@/components/drawing/DrawingLight";
import { DrawingLibrary } from "@/components/drawing/DrawingLibrary";
import { FirstLightTitle } from "@/components/FirstLightTitle";
import { Fog } from "@/components/Fog";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { LandfallControl } from "@/components/LandfallControl";
import { LightLabel } from "@/components/LightLabel";
import { Line } from "@/components/Line";
import { Moment } from "@/components/Moment";
import { Preloader } from "@/components/Preloader";
import { Readings } from "@/components/Readings";
import { Room } from "@/components/Room";
import { SceneLayer } from "@/components/SceneLayer";
import { ScrollStage } from "@/components/ScrollStage";
import { Scrim } from "@/components/Scrim";
import { StoneControl } from "@/components/StoneControl";
import { StoreSync } from "@/components/StoreSync";
import { PhoneTest } from "@/components/PhoneTest";
import { TextMotion } from "@/components/TextMotion";
import { Turns } from "@/components/Turns";
import { roomIds } from "@/lib/beats";
import { chapterTitles } from "@/lib/content";
import { storyId } from "@/lib/story";

export default function Home() {
  return (
    <>
      <StoreSync />
      <Header />
      <SceneLayer />
      <Scrim />
      <Preloader />
      <AnchorLabels />
      <LightLabel />
      <Fog />
      <Cursor />
      <ScrollStage footer={<Footer />}>
        <main id={storyId} tabIndex={-1} className="outline-none">
          <Chapter id="low-water">
            <Hero />
          </Chapter>
          <Chapter id="foundation">
            <ChapterTitle id="foundation" />
            <Line id="bed" />
            <Line id="first-course" />
            <Line id="flood" />
          </Chapter>
          <Chapter id="courses">
            <ChapterTitle id="courses" />
            <Line id="joints" />
            <Readings />
            <StoneControl />
          </Chapter>
          <Chapter id="shaft">
            <ChapterTitle id="shaft" />
            <Line id="wall" />
            <Line id="stair" shaded />
          </Chapter>
          <Chapter id="rooms">
            <ChapterTitle id="rooms" />
            <Turns>
              <Line id="rooms" />
              {roomIds.map((id) => (
                <Room key={id} id={id} />
              ))}
              <Line id="closing" />
            </Turns>
          </Chapter>
          <Chapter id="lantern">
            <ChapterTitle id="lantern" />
            <Line id="gallery" />
            <Line id="lens" />
          </Chapter>
          <Chapter id="climb">
            <Turns centred>
              <Moment id="climb-title">
                <ChapterTitle id="climb" />
              </Moment>
              <Line id="climb-door" />
              <Line id="climb-stair" />
              <Line id="climb-window" />
              <Line id="climb-kitchen" />
              <Line id="climb-sitting" />
              <Line id="climb-watch" />
              <Line id="climb-lens" />
            </Turns>
          </Chapter>
          <Chapter id="night">
            <ChapterTitle id="night" />
            <Line id="dark" />
          </Chapter>
          <Chapter id="first-light">
            <FirstLightTitle id="first-light-title">{chapterTitles["first-light"]}</FirstLightTitle>
            <Turns>
              <Line id="winding" />
              <Line id="rhythm" />
            </Turns>
            <CrankControl />
          </Chapter>
          <Chapter id="landfall">
            <ChapterTitle id="landfall" />
            <Turns>
              <Line id="offing" />
              <Moment id="question">
                <LandfallControl />
              </Moment>
            </Turns>
          </Chapter>
          <Chapter id="holdfast">
            <ChapterTitle id="holdfast" />
            <Line id="calm" />
          </Chapter>
        </main>
      </ScrollStage>
      <TextMotion />
      <PhoneTest />
      <DrawingLight />
      <DrawingLibrary />
    </>
  );
}
