// Draws the icons as vectors with MuPDF itself: node build/make-icon.ts
//   build/icon.ico  program (charcoal block #1E242B, folded "P" monogram in cream/gold/red)
//   build/file.ico  .pdf file (cream sheet with a gold fold, red "PDF" side label and "P" monogram)
//   build/icon.png  512 px, for reference, README and Electron in development
// In the small sizes (up to 24 px) the details are simplified and the strokes thicken to stay legible.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { mupdf } from "../src/engine/core.ts";

const INK = "#1e242b";
const EDGE = "#3b4554";
const PAGE_EDGE = "#8e8678";
const CREAM = "#f6ecdc";
const CREAM_SHADE = "#e3d6c0";
const GOLD = "#d4a24c";
const RED = "#c93b2b";
const RED_DARK = "#8b2217";

const K = 0.5523; // constant of the Bézier curve that approximates a quarter of a circle
const rgb = (h: string): [number, number, number] =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];

type DrawCanvas = ReturnType<typeof canvas>;

/** Drawing canvas on a grid of 72 units, rendered at `size` pixels. */
function canvas(size: number) {
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, size, size], true);
  pix.clear(); // no argument = fully transparent (clear(0) would leave opaque black)
  const m = mupdf.Matrix.scale(size / 72, size / 72);
  const dev = new mupdf.DrawDevice(mupdf.Matrix.identity, pix);
  const bold = new mupdf.Font("Helvetica-Bold");
  return {
    pix,
    fill: (p: mupdf.Path, c: string, alpha = 1) => dev.fillPath(p, false, m, mupdf.ColorSpace.DeviceRGB, rgb(c), alpha),
    stroke: (p: mupdf.Path, c: string, w: number, cap: "Round" | "Butt" = "Round", join: "Round" | "Miter" = "Round") =>
      dev.strokePath(
        p,
        new mupdf.StrokeState({ lineCap: cap, lineJoin: join, lineWidth: w, miterLimit: 4 }),
        m,
        mupdf.ColorSpace.DeviceRGB,
        rgb(c),
        1,
      ),
    /** Bold text centred on `cx`, with extra spacing between letters. */
    text(s: string, cx: number, baseline: number, px: number, c: string, tracking = 0) {
      const adv = [...s].map((ch) => bold.advanceGlyph(bold.encodeCharacter(ch.codePointAt(0)!), 0) * px);
      let x = cx - (adv.reduce((a, b) => a + b, 0) + tracking * (s.length - 1)) / 2;
      const t = new mupdf.Text();
      [...s].forEach((ch, i) => {
        t.showString(bold, [px, 0, 0, -px, x, baseline], ch);
        x += adv[i] + tracking;
      });
      dev.fillText(t, m, mupdf.ColorSpace.DeviceRGB, rgb(c), 1);
    },
    done: () => {
      dev.close();
      return pix;
    },
  };
}

function rounded(x: number, y: number, w: number, h: number, r: number) {
  const p = new mupdf.Path();
  const k = r * K;
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.curveTo(x + w - r + k, y, x + w, y + r - k, x + w, y + r);
  p.lineTo(x + w, y + h - r);
  p.curveTo(x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h);
  p.curveTo(x + r - k, y + h, x, y + h - r + k, x, y + h - r);
  p.lineTo(x, y + r);
  p.curveTo(x, y + r - k, x + r - k, y, x + r, y);
  p.closePath();
  return p;
}

/** Rectangle with its own radius for each corner: top left, top right, bottom right, bottom left. */
function roundedCorners(
  x: number,
  y: number,
  w: number,
  h: number,
  rtl: number,
  rtr: number,
  rbr: number,
  rbl: number,
) {
  const p = new mupdf.Path();
  p.moveTo(x + rtl, y);
  p.lineTo(x + w - rtr, y);
  if (rtr > 0) p.curveTo(x + w - rtr + rtr * K, y, x + w, y + rtr - rtr * K, x + w, y + rtr);
  p.lineTo(x + w, y + h - rbr);
  if (rbr > 0) p.curveTo(x + w, y + h - rbr + rbr * K, x + w - rbr + rbr * K, y + h, x + w - rbr, y + h);
  p.lineTo(x + rbl, y + h);
  if (rbl > 0) p.curveTo(x + rbl - rbl * K, y + h, x, y + h - rbl + rbl * K, x, y + h - rbl);
  p.lineTo(x, y + rtl);
  if (rtl > 0) p.curveTo(x, y + rtl - rtl * K, x + rtl - rtl * K, y, x + rtl, y);
  p.closePath();
  return p;
}

/**
 * Draws the folded "P" monogram (paper ribbon / rolled papyrus) inside a local 42×52 box,
 * placed at (ox, oy) with scale factor `s`.
 * `main` = front face of the ribbon (CREAM on a dark background; INK on a light background).
 * Triangular folds in gold (GOLD) and inner roll in crimson red (RED / RED_DARK).
 */
function drawFoldedP(c: DrawCanvas, ox: number, oy: number, s: number, main: string, creaseShade: string | null) {
  const px = (x: number) => ox + x * s;
  const py = (y: number) => oy + y * s;
  const poly = (pts: [number, number][]) => {
    const p = new mupdf.Path();
    p.moveTo(px(pts[0][0]), py(pts[0][1]));
    for (let i = 1; i < pts.length; i++) p.lineTo(px(pts[i][0]), py(pts[i][1]));
    p.closePath();
    return p;
  };

  // 1. Red inner face of the roll (continuous back curve of the "P")
  const curlBack = new mupdf.Path();
  curlBack.moveTo(px(26.2), py(11.4));
  curlBack.lineTo(px(38.8), py(11.4));
  curlBack.curveTo(px(41.4), py(15.4), px(41.6), py(20.6), px(39.4), py(24.8));
  curlBack.lineTo(px(26.6), py(26.4));
  curlBack.curveTo(px(29.0), py(22.0), px(28.8), py(15.6), px(26.2), py(11.4));
  curlBack.closePath();
  c.fill(curlBack, RED);

  // Soft upper shadow under the horizontal flap
  const curlTopShade = new mupdf.Path();
  curlTopShade.moveTo(px(26.2), py(11.4));
  curlTopShade.lineTo(px(38.8), py(11.4));
  curlTopShade.curveTo(px(39.7), py(12.8), px(40.3), py(14.3), px(40.6), py(15.8));
  curlTopShade.curveTo(px(36.2), py(14.4), px(31.4), py(14.4), px(27.8), py(15.6));
  curlTopShade.curveTo(px(27.3), py(14.0), px(26.8), py(12.6), px(26.2), py(11.4));
  curlTopShade.closePath();
  c.fill(curlTopShade, RED_DARK);

  // Soft lower shadow where the front roll meets the red curve
  const curlBotShade = new mupdf.Path();
  curlBotShade.moveTo(px(27.9), py(22.8));
  curlBotShade.curveTo(px(32.8), py(23.8), px(37.2), py(23.0), px(40.4), py(20.6));
  curlBotShade.curveTo(px(40.1), py(22.4), px(39.6), py(24.0), px(38.8), py(25.4));
  curlBotShade.lineTo(px(26.6), py(26.4));
  curlBotShade.curveTo(px(27.2), py(25.3), px(27.6), py(24.0), px(27.9), py(22.8));
  curlBotShade.closePath();
  c.fill(curlBotShade, RED_DARK);

  // 2. Rounded crimson red core of the papyrus spiral
  const spiralCore = new mupdf.Path();
  spiralCore.moveTo(px(22.8), py(17.8));
  spiralCore.curveTo(px(19.6), py(17.8), px(18.0), py(20.4), px(19.0), py(23.2));
  spiralCore.curveTo(px(19.9), py(25.4), px(23.2), py(25.6), px(25.2), py(24.2));
  spiralCore.curveTo(px(25.9), py(23.6), px(25.9), py(22.2), px(25.4), py(20.4));
  spiralCore.curveTo(px(25.0), py(18.8), px(24.2), py(17.8), px(22.8), py(17.8));
  spiralCore.closePath();
  c.fill(spiralCore, RED);

  // 3. Rolled front flap (base of the "P" bowl flowing with no edge to the outer tangent)
  const curlFront = new mupdf.Path();
  curlFront.moveTo(px(23.8), py(17.8));
  curlFront.curveTo(px(19.4), py(17.8), px(15.6), py(20.6), px(15.4), py(25.8));
  curlFront.curveTo(px(15.2), py(32.0), px(20.4), py(36.4), px(27.2), py(36.0));
  curlFront.curveTo(px(34.6), py(35.6), px(40.2), py(30.4), px(40.7), py(21.4));
  curlFront.curveTo(px(38.6), py(24.8), px(34.4), py(26.4), px(28.4), py(26.4));
  curlFront.curveTo(px(24.2), py(26.4), px(21.4), py(25.2), px(21.4), py(22.4));
  curlFront.curveTo(px(21.4), py(20.4), px(22.5), py(19.2), px(23.8), py(19.2));
  curlFront.curveTo(px(24.6), py(19.2), px(24.6), py(17.8), px(23.8), py(17.8));
  curlFront.closePath();
  c.fill(curlFront, main);

  // 4. Horizontal top bar with a continuous rounded shoulder up to (39.0, 11.8)
  const topBar = new mupdf.Path();
  topBar.moveTo(px(11.8), py(0.0));
  topBar.lineTo(px(25.2), py(0.0));
  topBar.curveTo(px(30.6), py(0.0), px(35.2), py(3.8), px(39.0), py(11.8));
  topBar.lineTo(px(11.8), py(11.8));
  topBar.closePath();
  c.fill(topBar, main);

  // Subtle vertical crease where the top bar meets the top fold
  if (creaseShade) {
    c.fill(
      poly([
        [11.8, 0.0],
        [14.8, 11.8],
        [11.8, 11.8],
      ]),
      creaseShade,
    );
  }

  // 5. Main vertical stem (with 45° chamfers at the top and at the base)
  c.fill(
    poly([
      [0.0, 11.8],
      [11.8, 11.8],
      [11.8, 40.2],
      [0.0, 52.0],
    ]),
    main,
  );

  // Subtle crease under the top left triangular fold
  if (creaseShade) {
    c.fill(
      poly([
        [0.0, 11.8],
        [11.8, 11.8],
        [11.8, 15.2],
      ]),
      creaseShade,
    );
  }

  // 6. Top left triangular fold in gold
  c.fill(
    poly([
      [0.0, 11.8],
      [11.8, 0.0],
      [11.8, 11.8],
    ]),
    GOLD,
  );

  // 7. Bottom right triangular fold of the stem in gold
  c.fill(
    poly([
      [0.0, 52.0],
      [11.8, 40.2],
      [11.8, 52.0],
    ]),
    GOLD,
  );
}

function appIcon(size: number): mupdf.Pixmap {
  const c = canvas(size);
  c.fill(rounded(0, 0, 72, 72, 16), INK);
  // Subtle outline: guarantees a clean cut-out on a dark taskbar
  c.stroke(rounded(1.1, 1.1, 69.8, 69.8, 15.0), EDGE, size <= 24 ? 2.4 : 1.7);

  if (size <= 24) {
    // At 16–24 px, enlarges the monogram for maximum legibility with no fragile details
    drawFoldedP(c, 13.5, 8.0, 1.07, CREAM, null);
  } else {
    drawFoldedP(c, 15.8, 10.0, 1.0, CREAM, CREAM_SHADE);
  }
  return c.done();
}

function fileIcon(size: number): mupdf.Pixmap {
  const c = canvas(size);
  const small = size <= 24;

  // 1. Cream vertical sheet with a folded top right corner (dog-ear)
  const px = 16;
  const py = 4;
  const pw = 48;
  const ph = 64;
  const fold = 15;
  const r = 4.6;
  const rk = r * K;

  const page = new mupdf.Path();
  page.moveTo(px + r, py);
  page.lineTo(px + pw - fold, py);
  page.lineTo(px + pw, py + fold);
  page.lineTo(px + pw, py + ph - r);
  page.curveTo(px + pw, py + ph - r + rk, px + pw - r + rk, py + ph, px + pw - r, py + ph);
  page.lineTo(px + r, py + ph);
  page.curveTo(px + r - rk, py + ph, px, py + ph - r + rk, px, py + ph - r);
  page.lineTo(px, py + r);
  page.curveTo(px, py + r - rk, px + r - rk, py, px + r, py);
  page.closePath();
  c.fill(page, CREAM);

  // Subtle shadow under the top right fold
  if (!small) {
    const foldShadow = new mupdf.Path();
    foldShadow.moveTo(px + pw - fold, py + fold);
    foldShadow.lineTo(px + pw, py + fold);
    foldShadow.lineTo(px + pw, py + fold + 8.5);
    foldShadow.closePath();
    c.fill(foldShadow, CREAM_SHADE);
  }

  // Fold of the top right corner in gold
  const corner = new mupdf.Path();
  const cr = 2.4;
  const crk = cr * K;
  const fx = px + pw - fold;
  const fy = py + fold;
  corner.moveTo(fx, py);
  corner.lineTo(fx, fy - cr);
  corner.curveTo(fx, fy - cr + crk, fx + cr - crk, fy, fx + cr, fy);
  corner.lineTo(px + pw, fy);
  corner.closePath();
  c.fill(corner, GOLD);

  // Discreet outline of the sheet (contrast in both the light and the dark Explorer)
  c.stroke(page, PAGE_EDGE, small ? 2.2 : 1.4, "Round", "Round");

  // 2. Folded "P" monogram (charcoal + gold + red) in the bottom right corner of the sheet
  if (small) {
    drawFoldedP(c, 32.0, 38.0, 0.54, INK, null);
  } else {
    drawFoldedP(c, 36.2, 37.2, 0.51, INK, null);
  }

  // 3. Back fold of the side label (dark red wrap behind the left edge)
  const tagX = small ? 5.5 : 7.0;
  const tagY = small ? 16.5 : 18.5;
  const tagW = small ? 42.0 : 38.5;
  const tagH = small ? 16.5 : 17.0;

  const wrap = new mupdf.Path();
  wrap.moveTo(tagX + 0.4, tagY + tagH);
  wrap.lineTo(px, tagY + tagH);
  wrap.lineTo(px, tagY + tagH + (small ? 5.5 : 7.0));
  wrap.closePath();
  c.fill(wrap, RED_DARK);

  // 4. Crimson red "PDF" side label sticking out to the left
  c.fill(roundedCorners(tagX, tagY, tagW, tagH, 1.4, 2.8, 2.8, 0.6), RED);

  // At sizes >= 32 px shows "PDF" in cream; in the smaller ones (16–24 px) only the clean red strip stays
  if (size >= 32) {
    c.text("PDF", tagX + tagW / 2 + 0.3, tagY + 12.6, 11.4, CREAM, 0.65);
  }

  return c.done();
}

// ---------- .ico file ----------

/** 256 px entry as PNG; the smaller ones as 32-bit bitmaps (a format every program accepts). */
function icoEntry(pix: mupdf.Pixmap): Buffer {
  const w = pix.getWidth(),
    h = pix.getHeight();
  if (w >= 256) return Buffer.from(pix.asPNG());
  const src = pix.getPixels(); // RGBA with the colour premultiplied by the transparency
  const maskRow = Math.ceil(w / 32) * 4;
  const out = Buffer.alloc(40 + w * h * 4 + maskRow * h);
  out.writeUInt32LE(40, 0);
  out.writeInt32LE(w, 4);
  out.writeInt32LE(h * 2, 8);
  out.writeUInt16LE(1, 12);
  out.writeUInt16LE(32, 14);
  out.writeUInt32LE(w * h * 4, 20);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4,
        d = 40 + ((h - 1 - y) * w + x) * 4,
        a = src[s + 3];
      const un = (v: number) => (a ? Math.min(255, Math.round((v * 255) / a)) : 0);
      out[d] = un(src[s + 2]);
      out[d + 1] = un(src[s + 1]);
      out[d + 2] = un(src[s]);
      out[d + 3] = a;
    }
  return out;
}

function ico(draw: (size: number) => mupdf.Pixmap, sizes = [256, 128, 64, 48, 40, 32, 24, 20, 16]): Buffer {
  const entries = sizes.map((s) => ({ s, data: icoEntry(draw(s)) }));
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach((e, i) => {
    const o = 6 + i * 16;
    head[o] = e.s >= 256 ? 0 : e.s;
    head[o + 1] = e.s >= 256 ? 0 : e.s;
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(e.data.length, o + 8);
    head.writeUInt32LE(offset, o + 12);
    offset += e.data.length;
  });
  return Buffer.concat([head, ...entries.map((e) => e.data)]);
}

const here = import.meta.dirname;
writeFileSync(join(here, "icon.ico"), ico(appIcon));
writeFileSync(join(here, "file.ico"), ico(fileIcon));
writeFileSync(join(here, "icon.png"), appIcon(512).asPNG());
// previews to check by eye (they do not go into the installer)
for (const s of [256, 48, 32, 16]) {
  writeFileSync(join(here, `preview-app-${s}.png`), appIcon(s).asPNG());
  writeFileSync(join(here, `preview-file-${s}.png`), fileIcon(s).asPNG());
}
console.log("build/icon.ico, build/file.ico, build/icon.png and previews made");
