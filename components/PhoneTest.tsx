"use client";

import { useEffect, useState } from "react";
import type { Camera, Object3D, Scene, WebGLRenderer } from "three";
import { Mesh } from "three";
import { land } from "@/lib/jump";
import { scrollAtStory } from "@/lib/story";

/** The trial's measurement on a phone: it visits fixed places by itself, switches one thing at a time and ends in a table. */
type Root = { gl: WebGLRenderer; scene: Scene; camera: Camera; setDpr: (dpr: number) => void };
type Switches = Record<"baked" | "under" | "cut" | "joints", boolean>;
type Trial = { __root?: Root; __trial?: Switches; __js?: number };
type Row = Record<string, number>;

const key = "phone-test";
const all = ["baked", "under", "cut", "joints"] as const;
const places: Record<string, number[]> = { "1": [2.5, 4.61, 6.68, 7.52, 8.76, 9.6, 10.35, 10.77], "2": [2.5, 7.52, 8.76, 10.35], "3": [2.5, 7.52, 8.76, 10.35] };
const next: Record<string, string> = { "1": "/?tier=low&noise=table&test=2", "2": "/?tier=low&noise=table&aa=0&test=3" };
const groups: Record<string, RegExp> = {
  stones: /^Stone/,
  rock: /^(Reef|Cap|Bed)Material/,
  sea: /^Sea(Material)/,
  sky: /^SkyMaterial/,
  top: /^(Top|Flame|Beam)/,
  inside: /^(Furniture|Floor|ShaftIron|Weight|Iron)/,
  storm: /^(Storm|Rain|Spindrift|WallWater)/,
};

const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;

const quick = typeof window !== "undefined" && window.location.search.includes("quick");

async function measure(pass: string, say: (text: string) => void): Promise<Row[]> {
  const shared = window as unknown as Trial;
  const { __root: root, __trial: trial } = shared;
  if (!root || !trial) throw new Error("no scene");
  const { gl, scene, camera } = root;
  const context = gl.getContext() as WebGL2RenderingContext;
  const pixel = new Uint8Array(4);
  const meshes: Mesh[] = [];
  scene.traverse((object: Object3D) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  const only = (names: readonly string[]) => {
    for (const name of all) trial[name] = names.includes(name);
  };
  const synced = async (count = quick ? 1 : 5) => {
    await frame();
    await frame();
    const list: number[] = [];
    for (let i = 0; i <= count; i += 1) {
      const from = performance.now();
      gl.render(scene, camera);
      context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
      if (i > 0) list.push(performance.now() - from);
    }
    return list.reduce((sum, value) => sum + value, 0) / list.length;
  };
  const live = async (ms: number) => {
    await frame();
    await frame();
    const list: number[] = [];
    shared.__js = 0;
    const from = await frame();
    let last = from;
    while (last - from < (quick ? ms / 3 : ms)) {
      const now = await frame();
      list.push(now - last);
      last = now;
    }
    return { interval: median(list), js: (shared.__js ?? 0) / list.length };
  };
  const without = async (pattern: RegExp) => {
    const masks = meshes.map((mesh) => mesh.layers.mask);
    for (const mesh of meshes) if (pattern.test(String((mesh.material as { constructor: { name: string } }).constructor.name))) mesh.layers.mask = 0;
    const ms = await synced();
    meshes.forEach((mesh, i) => (mesh.layers.mask = masks[i] ?? 1));
    return ms;
  };
  const vertices = async () => {
    context.enable(context.RASTERIZER_DISCARD);
    const ms = await synced();
    context.disable(context.RASTERIZER_DISCARD);
    return ms;
  };
  const overlay = (shown: boolean) => {
    for (const element of document.querySelectorAll<HTMLElement>("body > *, main")) {
      if (!element.querySelector("canvas") && !element.closest("[data-phone-test]")) element.style.visibility = shown ? "" : "hidden";
    }
  };

  const rows: Row[] = [];
  const list = (places[pass] ?? []).slice(0, quick ? 1 : undefined);
  for (const [index, place] of list.entries()) {
    say(`Merenje ${pass} od 3, mesto ${index + 1} od ${list.length}`);
    only([]);
    land(Math.round(scrollAtStory(place)));
    for (let i = 0; i < 8; i += 1) await frame();
    const row: Row = { place };
    if (pass === "1") {
      const asIs = await live(1500);
      row.live = asIs.interval;
      row.js = asIs.js;
      overlay(false);
      row.liveNoPage = (await live(900)).interval;
      overlay(true);
      const render = gl.render.bind(gl);
      gl.render = () => undefined;
      row.liveNoScene = (await live(700)).interval;
      gl.render = render;
      row.old125 = await synced();
      root.setDpr(1);
      row.old1 = await synced();
      row.oldVertices = await vertices();
      for (const name of all) {
        only([name]);
        row[name] = await synced();
      }
      only(all);
      row.new1 = await synced();
      row.newVertices = await vertices();
      for (const [name, pattern] of Object.entries(groups)) row[`no_${name}`] = await without(pattern);
      root.setDpr(2);
      row.new2 = await synced();
      row.liveNew2 = (await live(1200)).interval;
      root.setDpr(1.25);
      row.liveNew125 = (await live(1200)).interval;
      only([]);
      row.old125again = await synced();
    } else {
      only(all);
      for (const dpr of [1, 1.5, 2]) {
        root.setDpr(dpr);
        row[`new${dpr}`] = await synced();
      }
      row.liveNew2 = (await live(1200)).interval;
      root.setDpr(1.5);
      row.liveNew15 = (await live(1200)).interval;
      root.setDpr(1.25);
    }
    rows.push(row);
  }
  return rows;
}

export function PhoneTest() {
  const [text, setText] = useState("");
  const [table, setTable] = useState("");
  const [awake, setAwake] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shared = window as unknown as Trial;
    const html = document.documentElement;
    if (params.has("try") && shared.__trial) for (const name of all) shared.__trial[name] = true;
    const pass = params.get("test");
    if (!pass) return;
    let gone = false;
    // The phone would dim and lock while nobody touches it.
    const hold = async () => {
      if (!("wakeLock" in navigator)) throw new Error("no wake lock");
      await navigator.wakeLock.request("screen");
    };
    hold().catch(() => setAwake(false));
    const run = async () => {
      setText(`Merenje ${pass} od 3: čeka da se sajt učita`);
      while (html.dataset.preloader !== "released") await new Promise((done) => setTimeout(done, 200));
      if (html.dataset.scene !== "ready") throw new Error("scena nije krenula");
      await new Promise((done) => setTimeout(done, 1500));
      const rows = await measure(pass, setText);
      if (gone) return;
      const kept = pass === "1" ? "" : (window.sessionStorage.getItem(key) ?? "");
      const lines = rows.map((row) => `${pass};${Object.entries(row).map(([name, value]) => `${name}=${Math.round(value * 10) / 10}`).join(";")}`);
      const head = pass === "1" ? `${navigator.userAgent}\n${window.innerWidth}x${window.innerHeight} dpr ${window.devicePixelRatio} tier ${html.dataset.tier}\n` : "";
      const whole = `${kept}${head}${lines.join("\n")}\n`;
      window.sessionStorage.setItem(key, whole);
      const following = next[pass];
      if (following) window.location.replace(quick ? `${following}&quick` : following);
      else {
        setText("Gotovo");
        setTable(whole);
      }
    };
    run().catch((error: unknown) => setText(`Merenje je stalo: ${error instanceof Error ? error.message : String(error)}`));
    return () => {
      gone = true;
    };
  }, []);

  if (!text) return null;
  const button = "pointer-events-auto border border-current px-4 py-2 type-ui";
  return (
    <div data-phone-test className="pointer-events-auto touch-none fixed inset-x-0 bottom-0 z-50 flex flex-col gap-4 bg-night-water p-4 text-lamp">
      <p className="type-ui">{text}</p>
      {table ? (
        <div className="flex flex-wrap gap-4">
          <button type="button" className={button} onClick={() => void navigator.clipboard.writeText(table)}>
            Kopiraj tabelu
          </button>
          <button type="button" className={button} onClick={() => window.location.assign("/?tier=low&noise=table&aa=0&try=1&dpr=2")}>
            Isprobaj predlog
          </button>
          <button type="button" className={button} onClick={() => window.location.assign("/")}>
            Sajt kao sada
          </button>
        </div>
      ) : (
        <p className="type-ui">{awake ? "Ne diraj ekran dok ne piše „Gotovo“." : "Na svakih petnaestak sekundi dodirni ovu tablu, da se ekran ne ugasi."}</p>
      )}
    </div>
  );
}
