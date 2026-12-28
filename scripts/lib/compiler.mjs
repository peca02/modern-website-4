// Plays a first visit in the page, for scripts/flow.mjs (page.addInitScript): this container's browser compiles every shader
// at once when it is first used, while a visitor's makes the programs ready one after another in the background.

/**
 * Runs in the page before its own scripts, so it uses nothing from outside itself. Offers KHR_parallel_shader_compile and
 * answers that the programs are ready one after another, `each` seconds apart; from program number `late` on they come
 * `gap` seconds later (null: never). `first`: seconds the first one takes, by which the page tells a slow driver. Nothing is
 * drawn, which on the CPU would take the time; window.__draws keeps when something would have been.
 */
export function slowCompiler({ each, late = Infinity, gap = null, first = each }) {
  const completion = 0x91b1;
  const extension = "KHR_parallel_shader_compile";
  const gl = WebGL2RenderingContext.prototype;
  const ready = new WeakMap();
  let last = 0;
  let made = 0;
  window.__draws = [];
  const wrap = (name, make) => {
    gl[name] = make(gl[name]);
  };
  wrap("linkProgram", (original) => function (program) {
    last = Math.max(last, performance.now()) + (made === 0 ? first : each) * 1000;
    made += 1;
    ready.set(program, made < late ? last : gap === null ? Infinity : last + gap * 1000);
    return original.call(this, program);
  });
  wrap("getProgramParameter", (original) => function (program, name) {
    return name === completion ? performance.now() >= (ready.get(program) ?? 0) : original.call(this, program, name);
  });
  wrap("getExtension", (original) => function (name) {
    return name === extension ? { COMPLETION_STATUS_KHR: completion } : original.call(this, name);
  });
  wrap("getSupportedExtensions", (original) => function () {
    return [...original.call(this), extension];
  });
  for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) {
    wrap(name, () => () => {
      window.__draws.push(performance.now());
    });
  }
}

/**
 * Keeps, frame by frame, what a visitor sees of the page's opening in window.__opening: one entry each time something
 * changed, with the seconds since the visit began.
 */
export function watchOpening() {
  const seen = [];
  window.__opening = seen;
  let last = "";
  const shows = (element) => {
    let opacity = 1;
    for (let at = element; at; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.display === "none" || style.visibility === "hidden") return 0;
      opacity *= Number(style.opacity);
    }
    return Math.round(opacity * 20) / 20;
  };
  const look = () => {
    requestAnimationFrame(look);
    const html = document.documentElement;
    const cover = document.querySelector("[data-cover]");
    if (!html || !cover) return;
    const title = document.querySelector("section[data-chapter] h1 span");
    const entry = {
      state: html.dataset.preloader ?? "none",
      scene: html.dataset.scene ?? "none",
      share: Number(cover.dataset.share ?? 0),
      cover: shows(cover),
      ground: getComputedStyle(cover.firstElementChild).backgroundColor,
      title: shows(title),
      header: shows(document.querySelector("header")),
      fog: Number(document.querySelector("[data-fog]").style.opacity || 0),
      story: Number(html.dataset.story ?? 0),
    };
    const text = JSON.stringify(entry);
    if (text === last) return;
    last = text;
    seen.push({ at: performance.now() / 1000, ...entry });
  };
  requestAnimationFrame(look);
}
