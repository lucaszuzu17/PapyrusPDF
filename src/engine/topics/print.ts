import * as mupdf from "mupdf";
import type { EngineContext } from "../context.ts";
import { assertPageRenderBudget, MAX_DPI, MAX_PIXMAP_DIM, RENDER_MAX_PIXELS } from "../render-limits.ts";
import type { Rect } from "../types.ts";

/** Page as a PNG or JPEG image. */
export function pageImage(ctx: EngineContext, index: number, dpi: number, format: "png" | "jpg"): Uint8Array {
  if (!Number.isFinite(dpi) || dpi <= 0 || dpi > MAX_DPI) throw new Error(ctx.t("main.engineBadArguments"));
  const page = ctx.d().loadPage(index);
  try {
    assertPageRenderBudget(page.getBounds() as Rect, dpi / 72, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, ctx.lang);
    const pix = page.toPixmap(mupdf.Matrix.scale(dpi / 72, dpi / 72), mupdf.ColorSpace.DeviceRGB, false, true);
    try {
      pix.setResolution(dpi, dpi);
      return new Uint8Array(format === "png" ? pix.asPNG() : pix.asJPEG(90));
    } finally {
      pix.destroy();
    }
  } finally {
    page.destroy();
  }
}

/** Page for vector printing (SVG). By default turns landscape pages 90° to fit portrait; `opts` can control it. */
export function printSvg(
  ctx: EngineContext,
  index: number,
  maxBytes = 8_000_000,
  opts?: { autoRotate?: boolean; includeAnnots?: boolean },
): string | null {
  const autoRotate = opts?.autoRotate ?? true;
  const includeAnnots = opts?.includeAnnots ?? true;
  const page = ctx.d().loadPage(index);
  const [x0, y0, x1, y1] = page.getBounds();
  const w = x1 - x0,
    h = y1 - y0;
  const rotate = autoRotate && w > h;
  const outW = rotate ? h : w;
  const outH = rotate ? w : h;
  let m: mupdf.Matrix = mupdf.Matrix.translate(-x0, -y0);
  if (rotate) m = mupdf.Matrix.concat(m, mupdf.Matrix.concat(mupdf.Matrix.rotate(90), mupdf.Matrix.translate(h, 0)));
  const buf = new mupdf.Buffer();
  const writer = new mupdf.DocumentWriter(buf, "svg", "");
  try {
    const dev = writer.beginPage([0, 0, outW, outH]);
    if (includeAnnots) page.run(dev, m);
    else page.runPageContents(dev, m);
    writer.endPage();
    writer.close();
    if (buf.getLength() > maxBytes) return null;
    return buf.asString();
  } catch {
    return null;
  } finally {
    buf.destroy();
    page.destroy();
  }
}

/** Page for printing as PNG. By default turns landscape pages 90°; `opts` can control it. */
export function printImage(
  ctx: EngineContext,
  index: number,
  dpi: number,
  opts?: { autoRotate?: boolean; includeAnnots?: boolean; grayscale?: boolean },
): Uint8Array {
  if (!Number.isFinite(dpi) || dpi <= 0 || dpi > MAX_DPI) throw new Error(ctx.t("main.engineBadArguments"));
  const autoRotate = opts?.autoRotate ?? true;
  const includeAnnots = opts?.includeAnnots ?? true;
  const cs = opts?.grayscale ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB;
  const page = ctx.d().loadPage(index);
  try {
    const bounds = page.getBounds() as Rect;
    assertPageRenderBudget(bounds, dpi / 72, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, ctx.lang);
    const [x0, y0, x1, y1] = bounds;
    let m = mupdf.Matrix.scale(dpi / 72, dpi / 72);
    if (autoRotate && x1 - x0 > y1 - y0) m = mupdf.Matrix.concat(m, mupdf.Matrix.rotate(90));
    const pix = page.toPixmap(m, cs, false, includeAnnots);
    try {
      return new Uint8Array(pix.asPNG());
    } finally {
      pix.destroy();
    }
  } finally {
    page.destroy();
  }
}
