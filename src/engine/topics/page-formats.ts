import * as mupdf from "mupdf";
import { appendContent, n3, openStates, rg } from "../content.ts";
import type { EngineContext } from "../context.ts";
import type { BatesSpec, CropMargins, DocInfo, PageLabelRule, Rect } from "../types.ts";
import { encodeLineOps } from "./editing-fonts.ts";

// ---------- Bates numbering and page labels ----------

/**
 * Sequential Bates numbering (e.g. PROC-000001). Returns the next free number
 * to chain several files of a batch automatically.
 */
export function addBatesNumbering(ctx: EngineContext, spec: BatesSpec): { nextNumber: number; info: DocInfo } {
  const total = ctx.d().countPages();
  const pages = spec.pages?.length ? spec.pages : Array.from({ length: total }, (_, i) => i);
  const prefix = spec.prefix ?? "";
  const suffix = spec.suffix ?? "";
  const digits = Math.max(1, Math.min(12, Math.floor(spec.digits ?? 6)));
  const pos = spec.pos ?? "br";
  const size = spec.size ?? 10;
  const margin = spec.margin ?? 24;
  const color = spec.color ?? [0.15, 0.15, 0.15];
  let num = Math.max(0, Math.floor(spec.startNumber));

  ctx.op("Bates numbering", () => {
    for (const index of pages) {
      if (index < 0 || index >= total) continue;
      const text = `${prefix}${String(num++).padStart(digits, "0")}${suffix}`;
      const page = ctx.d().loadPage(index);
      const [x0, y0, x1, y1] = page.getBounds();
      page.destroy();
      const fonts: Record<string, mupdf.PDFObject> = {};
      const enc = encodeLineOps(ctx, text, "Helvetica", size, fonts);
      const x = pos[1] === "l" ? x0 + margin : pos[1] === "r" ? x1 - margin - enc.width : (x0 + x1 - enc.width) / 2;
      const y = pos[0] === "t" ? y0 + margin + size * 0.75 : y1 - margin;
      const ops = `BT\n${rg(color)}\n1 0 0 -1 ${n3(x)} ${n3(y)} Tm ${enc.ops}\nET`;
      appendContent(ctx, index, ops, fonts);
    }
  });
  return { nextNumber: num, info: ctx.engine.info() };
}

/** Sets page label ranges (/PageLabels), e.g. Roman numerals on the cover/outline and Arabic ones in the body. */
export function setPageLabelRules(ctx: EngineContext, rules: PageLabelRule[]): DocInfo {
  const total = ctx.d().countPages();
  const sorted = [...rules]
    .filter((r) => Number.isInteger(r.startPage) && r.startPage >= 0 && r.startPage < total)
    .sort((a, b) => a.startPage - b.startPage);
  ctx.op("Page labels", () => {
    const doc = ctx.d();
    const root = doc.getTrailer().get("Root").resolve();
    if (root.isDictionary()) root.delete("PageLabels");
    for (const r of sorted) {
      const style = r.style === "none" ? mupdf.PDFDocument.PAGE_LABEL_NONE : r.style;
      doc.setPageLabels(r.startPage, style, r.prefix ?? "", Math.max(1, Math.floor(r.startAt ?? 1)));
    }
  });
  return ctx.engine.info();
}

export function clearPageLabels(ctx: EngineContext): DocInfo {
  ctx.op("Clear page labels", () => {
    const root = ctx.d().getTrailer().get("Root").resolve();
    if (root.isDictionary()) root.delete("PageLabels");
  });
  return ctx.engine.info();
}

/** Crops the visual margins of the given pages (in points; 1 mm ≈ 2.835 pt). Can be undone. */
export function cropPages(ctx: EngineContext, indices: number[], margins: CropMargins): DocInfo {
  const top = Math.max(0, margins.top),
    right = Math.max(0, margins.right);
  const bottom = Math.max(0, margins.bottom),
    left = Math.max(0, margins.left);
  if (!top && !right && !bottom && !left) return ctx.engine.info();
  ctx.op("Crop pages", () => {
    for (const i of indices) {
      const page = ctx.d().loadPage(i);
      const obj = page.getObject();
      const boxObj = obj.getInheritable("CropBox").isArray()
        ? obj.getInheritable("CropBox")
        : obj.getInheritable("MediaBox");
      const box: Rect = [
        boxObj.get(0).asNumber(),
        boxObj.get(1).asNumber(),
        boxObj.get(2).asNumber(),
        boxObj.get(3).asNumber(),
      ];
      const rotObj = obj.getInheritable("Rotate");
      const rot = rotObj.isNull() ? 0 : ((rotObj.asNumber() % 360) + 360) % 360;
      // Converts visual margins (top/right/bottom/left) to the PDF's space without rotation (y up)
      const [mL, mB, mR, mT] =
        rot === 90
          ? [top, left, bottom, right]
          : rot === 180
            ? [right, top, left, bottom]
            : rot === 270
              ? [bottom, right, top, left]
              : [left, bottom, right, top];
      const x0 = box[0] + mL,
        y0 = box[1] + mB,
        x1 = box[2] - mR,
        y1 = box[3] - mT;
      if (x1 - x0 < 36 || y1 - y0 < 36) {
        page.destroy();
        throw new Error(ctx.t("engine.cropTooLarge"));
      }
      page.setPageBox("CropBox", [x0, y0, x1, y1]);
      page.destroy();
    }
  });
  return ctx.engine.info();
}

/** Sets the page size to A4 or Letter (keeping portrait/landscape and centring the content). */
export function normalizePageSizes(ctx: EngineContext, indices: number[], target: "A4" | "Letter"): DocInfo {
  const [shortSide, longSide] = target === "Letter" ? [612, 792] : [595, 842];
  ctx.op(`Standardise pages (${target})`, () => {
    const doc = ctx.d();
    for (const i of indices) {
      const pageObj = doc.findPage(i);
      const boxObj = pageObj.getInheritable("CropBox").isArray()
        ? pageObj.getInheritable("CropBox")
        : pageObj.getInheritable("MediaBox");
      const x0 = boxObj.get(0).asNumber(),
        y0 = boxObj.get(1).asNumber();
      const x1 = boxObj.get(2).asNumber(),
        y1 = boxObj.get(3).asNumber();
      const w = x1 - x0,
        h = y1 - y0;
      if (!(w > 0 && h > 0)) continue;
      const [tw, th] = w > h ? [longSide, shortSide] : [shortSide, longSide];
      if (Math.abs(w - tw) < 1 && Math.abs(h - th) < 1 && Math.abs(x0) < 1 && Math.abs(y0) < 1) continue;
      const s = Math.min(tw / w, th / h);
      const tx = (tw - w * s) / 2 - x0 * s;
      const ty = (th - h * s) / 2 - y0 * s;
      const old = pageObj.get("Contents");
      const oldParts: mupdf.PDFObject[] = [];
      if (old.isArray())
        old.forEach((v) => {
          oldParts.push(v);
        });
      else if (!old.isNull()) oldParts.push(old);
      let open = 0;
      try {
        open = openStates(oldParts.map((v) => (v.isStream() ? v.readStream().asString() : "")).join("\n"));
      } catch {
        /* assume it is balanced */
      }
      const arr = doc.newArray();
      arr.push(doc.addStream(`q ${n3(s)} 0 0 ${n3(s)} ${n3(tx)} ${n3(ty)} cm\n`, {}));
      for (const v of oldParts) arr.push(v);
      arr.push(doc.addStream(`\n${"Q\n".repeat(open + 1)}`, {}));
      pageObj.put("Contents", arr);
      const nb = doc.newArray();
      nb.push(0);
      nb.push(0);
      nb.push(tw);
      nb.push(th);
      pageObj.put("MediaBox", nb);
      pageObj.put("CropBox", nb);
    }
  });
  return ctx.engine.info();
}
