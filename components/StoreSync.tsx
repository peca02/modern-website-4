"use client";

import { useEffect } from "react";
import { layout } from "@/lib/beats";
import { gsap } from "@/lib/gsap";
import { startLoadClock } from "@/lib/loadClock";
import { pickTier, readDevice, readOverrides } from "@/lib/quality";
import { store } from "@/lib/store";
import { textColumns, writeTextSpans } from "@/lib/textColumns";

/** Starts the load clock and keeps the store's tier, viewport, pointer and text columns current. Renders nothing. */
export function StoreSync() {
  useEffect(() => {
    const html = document.documentElement;
    startLoadClock(html.dataset.preloader === "released");

    const overrides = readOverrides(window.location.search);
    store.tier = overrides.tier ?? pickTier(readDevice());
    store.tierForced = overrides.tier !== null;
    store.clock.frozen = overrides.clock !== null;
    store.clock.time = overrides.clock ?? 0;
    html.dataset.tier = store.tier;

    const onResize = () => {
      const { innerWidth: width, innerHeight: height } = window;
      store.viewport.width = width;
      store.viewport.height = height;
      store.viewport.dpr = window.devicePixelRatio || 1;
      store.viewport.wide = width / height >= layout.wideAspect;
    };
    const onPointerMove = (event: PointerEvent) => {
      store.pointer.x = event.clientX;
      store.pointer.y = event.clientY;
      store.pointer.nx = (event.clientX / store.viewport.width) * 2 - 1;
      store.pointer.ny = 1 - (event.clientY / store.viewport.height) * 2;
      store.pointer.inside = true;
    };
    const onPointerLeave = () => {
      store.pointer.inside = false;
    };

    const columns = textColumns();
    const onTick = () => writeTextSpans(columns);

    onResize();
    gsap.ticker.add(onTick);
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    html.addEventListener("pointerleave", onPointerLeave);
    return () => {
      gsap.ticker.remove(onTick);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      html.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return null;
}
