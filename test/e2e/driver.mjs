import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const OUT = join(process.cwd(), "test", "e2e-out");
mkdirSync(OUT, { recursive: true });
export const log = (...a) => console.log("[e2e]", ...a);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What the scenarios use to drive the window: real mouse and keyboard input, and the engine. */
export function createDriver(win, { callEngine, hooks, userData }) {
  const wc = win.webContents;
  const js = (code) => wc.executeJavaScript(code, true);
  const engine = (m, ...a) => callEngine(m, a);
  const waitFor = async (code, what, timeout = 15000) => {
    const t0 = Date.now();
    for (;;) {
      const v = await js(code).catch(() => null);
      if (v) return v;
      if (Date.now() - t0 > timeout) {
        await shot("error");
        throw new Error(`timed out waiting for: ${what}`);
      }
      await sleep(100);
    }
  };
  const expect = (cond, msg) => {
    if (!cond) throw new Error(`failed: ${msg}`);
    log("ok:", msg);
  };
  const shot = async (name) => {
    const img = await wc.capturePage();
    writeFileSync(join(OUT, `${name}.png`), img.toPNG());
    log("screenshot", name);
  };
  const mouse = (type, x, y, extra = {}) =>
    wc.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: "left", clickCount: 1, ...extra });
  const click = async (x, y) => {
    mouse("mouseDown", x, y);
    await sleep(30);
    mouse("mouseUp", x, y);
    await sleep(150);
  };
  const drag = async (x0, y0, x1, y1, steps = 12) => {
    mouse("mouseDown", x0, y0);
    for (let i = 1; i <= steps; i++) {
      mouse("mouseMove", x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
      await sleep(16);
    }
    mouse("mouseUp", x1, y1);
    await sleep(200);
  };
  /** Drags through every point while the window is frozen: the events all arrive together when it comes back. */
  const dragWhileBusy = async (points) => {
    const busy = js(`(() => { const t0 = performance.now(); while (performance.now() - t0 < 800); })()`);
    await sleep(100);
    mouse("mouseDown", ...points[0]);
    for (let k = 1; k < points.length; k++) {
      const [x0, y0] = points[k - 1];
      const [x1, y1] = points[k];
      for (let i = 1; i <= 10; i++) {
        mouse("mouseMove", x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10);
        await sleep(16);
      }
    }
    mouse("mouseUp", ...points[points.length - 1]);
    await busy;
    await sleep(200);
  };
  // The keyboard only gets through if the test window has the focus; if another program
  // took it in the middle of the script, takes it back before typing.
  const ensureFocus = () => {
    if (!win.isFocused()) win.focus();
    if (!wc.isFocused()) wc.focus();
  };
  const insertText = wc.insertText.bind(wc);
  wc.insertText = (text) => {
    ensureFocus();
    return insertText(text);
  };
  const key = async (keyCode, modifiers = []) => {
    ensureFocus();
    wc.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    if (keyCode === "Enter" && !modifiers.length) wc.sendInputEvent({ type: "char", keyCode: "\r" });
    wc.sendInputEvent({ type: "keyUp", keyCode, modifiers });
    await sleep(120);
  };
  const rectOf = (sel, nth = 0) =>
    js(
      `(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${nth}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
    );
  const button = async (label, scope = "") => {
    const r = await js(
      `(() => { const b = [...document.querySelectorAll(${JSON.stringify(`${scope} button`)})].find(b => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );
    if (!r) throw new Error(`button not found: ${label}`);
    await click(r.x, r.y);
  };
  /** point of the page (in pt) → window coordinates */
  const toScreen = async (page, x, y) => {
    const info = await engine("info");
    const p = info.pages[page];
    let r = await rectOf(`.page[data-page="${page}"]`);
    const z = r.w / p.width;
    // scrolls the reader so that the point is visible
    const v = await rectOf(".viewer");
    const sy = r.y + (y - p.y) * z;
    if (sy < v.y + 60 || sy > v.y + v.h - 60) {
      await js(`document.querySelector(".viewer").scrollTop += ${Math.round(sy - (v.y + v.h / 2))}`);
      await sleep(250);
      r = await rectOf(`.page[data-page="${page}"]`);
    }
    return [r.x + (x - p.x) * z, r.y + (y - p.y) * z];
  };
  const idle = () => waitFor(`!document.querySelector(".busy")`, "end of the operation", 120000);
  const rendered = (page = 0) =>
    waitFor(
      `(() => { const p = document.querySelector('.page[data-page="${page}"]'); return p && !p.querySelector('.page-loading'); })()`,
      `page ${page + 1} rendered`,
    );

  return {
    win,
    callEngine,
    hooks,
    userData,
    wc,
    js,
    engine,
    waitFor,
    expect,
    shot,
    mouse,
    click,
    drag,
    dragWhileBusy,
    ensureFocus,
    key,
    rectOf,
    button,
    toScreen,
    idle,
    rendered,
  };
}
