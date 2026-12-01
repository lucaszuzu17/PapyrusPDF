import * as mupdf from "mupdf";
import { formatDate } from "../../shared/i18n.ts";
import { appendContent, liveImage, n3, rg } from "../content.ts";
import type { EngineContext } from "../context.ts";
import type { HeaderFooterSpec, WatermarkSpec } from "../engine-types.ts";
import type { DocInfo, Rect } from "../types.ts";
import { removePageWatermarks } from "../watermarks.ts";
import { encodeLineOps } from "./editing-fonts.ts";

/**
 * Removes the watermarks of every page (those marked as such by Acrobat, Foxit and PapyrusPDF,
 * watermark layers and the one from Word). Can be undone.
 */
export function removeWatermarks(ctx: EngineContext): { removed: number; pages: number; info: DocInfo } {
  const doc = ctx.d();
  const n = doc.countPages();
  const hit = Array.from({ length: n }, (_, i) => i).filter((i) => removePageWatermarks(doc, i, true) > 0);
  let removed = 0;
  if (hit.length)
    ctx.op("Remove watermark", () => {
      for (const i of hit) removed += removePageWatermarks(doc, i);
    });
  return { removed, pages: hit.length, info: ctx.engine.info() };
}

/** Pastes an image (logo, photo, seal) directly over the content of a page. */
export function addImageToPage(ctx: EngineContext, index: number, rect: Rect, imageBytes: Uint8Array): DocInfo {
  ctx.op("Insert image on page", () => {
    const doc = ctx.d();
    const img = new mupdf.Image(imageBytes);
    let ref: mupdf.PDFObject;
    try {
      ref = liveImage(doc, img);
    } finally {
      img.destroy();
    }
    const key = `PapyrusIm${ref.asIndirect()}`;
    const [x0, y0, x1, y1] = rect;
    const w = Math.max(4, x1 - x0),
      h = Math.max(4, y1 - y0);
    // In page space (y down), the matrix [w 0 0 -h x0 y1] draws the image upright inside rect.
    const ops = `q ${n3(w)} 0 0 ${n3(-h)} ${n3(x0)} ${n3(y1)} cm /${key} Do Q`;
    appendContent(ctx, index, ops, {}, {}, false, { [key]: ref });
  });
  return ctx.engine.info();
}

// ---------- header, footer, numbering and watermark ----------

/**
 * Writes texts in the page margins. Placeholders: {p} page, {n} last number, {total} number of pages,
 * {date} today's date, {file} document name; {data} and {arquivo}, the names up to 1.0.2, work too.
 */
export function addHeaderFooter(ctx: EngineContext, spec: HeaderFooterSpec): DocInfo {
  const items = spec.items.filter((it) => it.text.trim());
  if (!items.length) return ctx.engine.info();
  const total = ctx.d().countPages();
  const pages = spec.pages?.length ? spec.pages : Array.from({ length: total }, (_, i) => i);
  const size = spec.size ?? 10;
  const margin = spec.margin ?? 28;
  const color = spec.color ?? [0.2, 0.2, 0.2];
  const today = formatDate(new Date(), ctx.lang);
  const start = spec.startAt ?? 1;
  ctx.op("Header and footer", () => {
    pages.forEach((index, k) => {
      const page = ctx.d().loadPage(index);
      const [x0, y0, x1, y1] = page.getBounds();
      page.destroy();
      const fonts: Record<string, mupdf.PDFObject> = {};
      let ops = `BT\n${rg(color)}\n`;
      for (const it of items) {
        const text = it.text
          .replaceAll("{p}", String(start + k))
          .replaceAll("{n}", String(start + pages.length - 1))
          .replaceAll("{total}", String(total))
          .replaceAll(/\{(?:date|data)\}/g, today)
          // last, and both names at once: a placeholder inside the document's name is not replaced
          .replaceAll(/\{(?:file|arquivo)\}/g, ctx.title);
        const enc = encodeLineOps(ctx, text, "Helvetica", size, fonts);
        const x =
          it.pos[1] === "l" ? x0 + margin : it.pos[1] === "r" ? x1 - margin - enc.width : (x0 + x1 - enc.width) / 2;
        const y = it.pos[0] === "t" ? y0 + margin + size * 0.75 : y1 - margin;
        ops += `1 0 0 -1 ${n3(x)} ${n3(y)} Tm ${enc.ops}\n`;
      }
      ops += "ET";
      appendContent(ctx, index, ops, fonts);
    });
  });
  return ctx.engine.info();
}

/** Large, transparent, turned text in the centre of the pages. */
export function addWatermark(ctx: EngineContext, spec: WatermarkSpec): DocInfo {
  if (!spec.text.trim()) return ctx.engine.info();
  const total = ctx.d().countPages();
  const pages = spec.pages?.length ? spec.pages : Array.from({ length: total }, (_, i) => i);
  const base = "Helvetica-Bold";
  const opacity = Math.min(1, Math.max(0.05, spec.opacity ?? 0.18));
  // The common mark is tagged as a watermark (the "Remove watermark" command finds it, as it does
  // those of Acrobat and Foxit). The recipient mark carries neither that tag nor the PapyrusGS name.
  const removable = spec.removable ?? true;
  const gs = `${removable ? "PapyrusGS" : "PapyrusGR"}${Math.round(opacity * 100)}`;
  const ang = ((spec.angle ?? 45) * Math.PI) / 180;
  const c = Math.cos(ang),
    s = Math.sin(ang);
  ctx.op("Watermark", () => {
    for (const index of pages) {
      const page = ctx.d().loadPage(index);
      const [x0, y0, x1, y1] = page.getBounds();
      page.destroy();
      const probeFonts: Record<string, mupdf.PDFObject> = {};
      const unit = encodeLineOps(ctx, spec.text, base, 1, probeFonts);
      // automatic size: the box of the text, once turned, fits 85% of the page
      const k = Math.max(0.5, unit.width),
        ac = Math.abs(c),
        as = Math.abs(s);
      const size =
        spec.size ??
        Math.max(8, Math.min(140, (0.85 * (x1 - x0)) / (k * ac + 0.7 * as), (0.85 * (y1 - y0)) / (k * as + 0.7 * ac)));
      const fonts: Record<string, mupdf.PDFObject> = {};
      const enc = encodeLineOps(ctx, spec.text, base, size, fonts);
      const w = enc.width,
        h = size * 0.7;
      const cx = (x0 + x1) / 2,
        cy = (y0 + y1) / 2;
      const x = cx - (w / 2) * c + (h / 2) * s;
      const y = cy + (w / 2) * s + (h / 2) * c;
      let ops =
        `/${gs} gs BT ${rg(spec.color ?? [0.6, 0.6, 0.6])} ` +
        `${n3(c)} ${n3(-s)} ${n3(-s)} ${n3(-c)} ${n3(x)} ${n3(y)} Tm ${enc.ops} ET`;
      if (removable) ops = `/Artifact <</Type /Pagination /Subtype /Watermark>> BDC q ${ops} Q EMC`;
      appendContent(ctx, index, ops, fonts, { [gs]: opacity }, spec.behind ?? false);
    }
  });
  return ctx.engine.info();
}
