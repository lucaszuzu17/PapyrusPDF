import * as mupdf from "mupdf";
import { imagePage } from "../content.ts";
import type { EngineContext } from "../context.ts";
import type { ImagePageOptions } from "../engine-types.ts";
import { SAVE_OPTIONS } from "../save-options.ts";
import type { DocInfo } from "../types.ts";

// ---------- organise pages ----------
export function rotatePages(ctx: EngineContext, indices: number[], degrees: number): DocInfo {
  ctx.op("Rotate pages", () => {
    for (const i of indices) {
      const obj = ctx.d().findPage(i);
      const cur = obj.getInheritable("Rotate");
      const val = cur.isNull() ? 0 : cur.asNumber();
      obj.put("Rotate", (((val + degrees) % 360) + 360) % 360);
    }
  });
  return ctx.engine.info();
}

/** Current rotation of the page (0, 90, 180 or 270 degrees). */
export function pageRotation(ctx: EngineContext, index: number): number {
  const r = ctx.d().findPage(index).getInheritable("Rotate");
  return r.isNull() ? 0 : ((r.asNumber() % 360) + 360) % 360;
}

export function deletePages(ctx: EngineContext, indices: number[]): DocInfo {
  const n = ctx.d().countPages();
  if (new Set(indices).size >= n) throw new Error(ctx.t("engine.deleteAllPages"));
  ctx.op("Delete pages", () => {
    for (const i of [...new Set(indices)].sort((a, b) => b - a)) ctx.d().deletePage(i);
  });
  return ctx.engine.info();
}

/** New order: list of old indexes (may repeat, to duplicate). */
export function reorderPages(ctx: EngineContext, order: number[]): DocInfo {
  ctx.op("Reorder pages", () => ctx.d().rearrangePages(order));
  return ctx.engine.info();
}

export function insertBlankPage(ctx: EngineContext, at: number, size: [number, number] = [595, 842]): DocInfo {
  ctx.op("Insert blank page", () => {
    const obj = ctx.d().addPage([0, 0, size[0], size[1]], 0, {}, "");
    ctx.d().insertPage(at, obj);
  });
  return ctx.engine.info();
}

/** Inserts every page of another PDF from position `at` (-1 = end). */
export function insertFromPdf(ctx: EngineContext, bytes: Uint8Array, at: number): DocInfo {
  let src: mupdf.PDFDocument | null = null;
  try {
    src = mupdf.Document.openDocument(bytes, "application/pdf").asPDF();
  } catch {
    /* handled below */
  }
  if (!src) throw new Error(ctx.t("engine.insertInvalidPdf"));
  if (src.needsPassword()) {
    src.destroy();
    throw new Error(ctx.t("engine.insertProtected"));
  }
  const from = src;
  try {
    ctx.op("Insert pages from file", () => {
      const map = ctx.d().newGraftMap();
      const n = from.countPages();
      const base = at < 0 ? ctx.d().countPages() : at;
      for (let i = 0; i < n; i++) map.graftPage(base + i, from, i);
    });
  } finally {
    from.destroy();
  }
  return ctx.engine.info();
}

/** Creates a new PDF with only the given pages. */
export function extractPages(ctx: EngineContext, indices: number[]): Uint8Array {
  const out = new mupdf.PDFDocument();
  const map = out.newGraftMap();
  for (const i of indices) map.graftPage(-1, ctx.d(), i);
  const buf = out.saveToBuffer(SAVE_OPTIONS);
  const bytes = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  out.destroy();
  return bytes;
}

/** Splits into parts of `every` pages. */
export function split(ctx: EngineContext, every: number): Uint8Array[] {
  const n = ctx.d().countPages();
  const parts: Uint8Array[] = [];
  for (let s = 0; s < n; s += every) {
    parts.push(ctx.engine.extractPages(Array.from({ length: Math.min(every, n - s) }, (_, k) => s + k)));
  }
  return parts;
}

/** Flattens every annotation, signature, stamp and filled field directly into the page content. */
export function flatten(ctx: EngineContext): { count: number; info: DocInfo } {
  const doc = ctx.d();
  const n = doc.countPages();
  let count = 0;
  for (let i = 0; i < n; i++) {
    const p = doc.loadPage(i);
    count += p.getAnnotations().filter((a) => a.getType() !== "Link").length;
    p.destroy();
  }
  if (count > 0) {
    ctx.op("Flatten PDF", () => {
      ctx.d().bake(true, true);
    });
  }
  return { count, info: ctx.engine.info() };
}

/** Removes hidden metadata (Info: Author, Creator, Producer, dates and XMP /Metadata streams). */
export function sanitizeMetadata(ctx: EngineContext): { removed: number; info: DocInfo } {
  let removed = 0;
  const keys = ["Author", "Creator", "Producer", "Subject", "Keywords", "CreationDate", "ModDate", "Title", "Trapped"];
  ctx.op("Clean metadata", () => {
    const doc = ctx.d();
    const trailer = doc.getTrailer();
    const infoObj = trailer.get("Info");
    if (!infoObj.isNull()) {
      const resolved = infoObj.isIndirect() ? infoObj.resolve() : infoObj;
      if (resolved.isDictionary()) {
        for (const k of keys) {
          if (!resolved.get(k).isNull()) {
            resolved.delete(k);
            removed++;
          }
        }
      }
      trailer.delete("Info");
    }
    const root = trailer.get("Root").resolve();
    if (root.isDictionary() && !root.get("Metadata").isNull()) {
      root.delete("Metadata");
      removed++;
    }
    const n = doc.countPages();
    for (let i = 0; i < n; i++) {
      const p = doc.findPage(i);
      if (!p.get("Metadata").isNull()) {
        p.delete("Metadata");
        removed++;
      }
    }
  });
  return { removed, info: ctx.engine.info() };
}

// ---------- images ----------

/** Creates a new PDF from images (one per page) and opens it. */
export function imagesToPdf(
  ctx: EngineContext,
  images: Uint8Array[],
  opts: ImagePageOptions = {},
  title = ctx.t("engine.images"),
): DocInfo {
  const doc = new mupdf.PDFDocument();
  for (const bytes of images) doc.insertPage(-1, imagePage(doc, bytes, opts));
  const buf = doc.saveToBuffer(SAVE_OPTIONS);
  const out = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  doc.destroy();
  const info = ctx.engine.open(out, title);
  ctx.modified = true;
  return { ...info, dirty: true };
}

/** Inserts images as new pages from position `at` (-1 = end). */
export function insertImages(
  ctx: EngineContext,
  images: Uint8Array[],
  at: number,
  opts: ImagePageOptions = {},
): DocInfo {
  ctx.op("Insert images", () => {
    const doc = ctx.d();
    let pos = at < 0 ? doc.countPages() : at;
    for (const bytes of images) doc.insertPage(pos++, imagePage(doc, bytes, opts));
  });
  return ctx.engine.info();
}
