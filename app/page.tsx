import { site } from "@/lib/content";

export default function Home() {
  return (
    <main>
      <h1>{site.name}</h1>
      <p>{site.storyLine}</p>
    </main>
  );
}
