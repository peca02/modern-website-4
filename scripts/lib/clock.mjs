// Takes over a page's clock and its drawing, for scripts/frames.mjs and scripts/contrast.mjs (page.addInitScript).

/** Runs in the page before its own scripts, so it uses nothing from outside itself. */
export function takeOver() {
  const nativeFrame = window.requestAnimationFrame.bind(window);
  const date = 1_700_000_000_000;
  let now = 1000;
  let waiting = new Map();
  let id = 0;
  window.requestAnimationFrame = (callback) => {
    id += 1;
    waiting.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (key) => waiting.delete(key);
  performance.now = () => now;
  Date.now = () => date + now;

  const control = {
    skip: false,
    links: 0,
    // The browser delivers scroll events and new sizes in its own frames.
    native: () => new Promise((done) => nativeFrame(() => done())),
    frame(ms) {
      now += ms;
      const running = waiting;
      waiting = new Map();
      for (const [key, callback] of running) if (running.has(key)) callback(now);
    },
    async run(ms, count) {
      for (let i = 0; i < count; i += 1) {
        await control.native();
        control.frame(ms);
      }
    },
    /** Runs the page through its loading and its opening, until it stands open; draws nothing from the scene's first frame on. */
    async open() {
      const { dataset } = document.documentElement;
      while (dataset.scene !== "ready" || !dataset.load?.includes("fonts") || !dataset.storyBounds) {
        if (dataset.scene === "failed") throw new Error("the scene failed");
        await control.run(16, 1);
      }
      control.skip = true;
      const { links } = control;
      while (dataset.preloader !== "released") await control.run(100, 1);
      return links;
    },
  };
  window.__frames = control;

  const gl = WebGL2RenderingContext.prototype;
  let viewport = [0, 0];
  const wrap = (name, make) => {
    gl[name] = make(gl[name]);
  };
  wrap("viewport", (original) => function (x, y, width, height) {
    viewport = [width, height];
    return original.call(this, x, y, width, height);
  });
  const kept = () => viewport[0] === viewport[1] && (viewport[0] === 1024 || viewport[0] === 2048);
  for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]) {
    wrap(name, (original) => function (...values) {
      if (!control.skip || kept()) original.apply(this, values);
    });
  }
  wrap("linkProgram", (original) => function (program) {
    control.links += 1;
    return original.call(this, program);
  });
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    return getContext.call(this, type, type === "webgl2" ? { ...options, preserveDrawingBuffer: true } : options);
  };
}
