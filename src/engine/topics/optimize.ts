import * as mupdf from "mupdf";
import type { EngineContext } from "../context.ts";
import { SAVE_OPTIONS } from "../save-options.ts";
import type { OptimizeOptions, OptimizeResult, SpaceAudit } from "../types.ts";
import { scratch } from "./save.ts";

/**
 * Compressed copy: shrinks large images (JPEG) and compacts the file.
 * Does not change the open document.
 */
export function exportCompressed(
  ctx: EngineContext,
  level: "light" | "medium" | "strong",
): {
  bytes: Uint8Array;
  before: number;
  after: number;
  images: number;
} {
  const r = ctx.engine.exportOptimized({ level });
  return { bytes: r.bytes, before: r.before, after: r.after, images: r.images };
}

/** Offline space audit: shows how much each category (images, fonts, streams, attachments…) takes in the PDF. */
export function auditSpace(ctx: EngineContext): SpaceAudit {
  const doc = ctx.d();
  const totalBytes = ctx.engine.peekBytes().length;

  let images = 0,
    fonts = 0,
    streams = 0,
    metadata = 0,
    attachments = 0;
  let imageCount = 0,
    fontCount = 0,
    attachmentCount = 0;
  const fontStreamNums = new Set<number>();

  const n = doc.countObjects();
  for (let num = 1; num < n; num++) {
    let obj: mupdf.PDFObject;
    try {
      obj = doc.newIndirect(num);
    } catch {
      continue;
    }
    if (obj.isDictionary()) {
      const typ = obj.get("Type").isName() ? obj.get("Type").asName() : "";
      if (typ === "FontDescriptor") {
        for (const fk of ["FontFile", "FontFile2", "FontFile3"]) {
          const ref = obj.get(fk);
          if (ref.isIndirect()) fontStreamNums.add(ref.asIndirect());
        }
      }
    }
  }

  const pageContentNums = new Set<number>();
  const pc = doc.countPages();
  for (let i = 0; i < pc; i++) {
    const c = doc.findPage(i).get("Contents");
    if (c.isIndirect()) pageContentNums.add(c.asIndirect());
    else if (c.isArray())
      c.forEach((v) => {
        if (v.isIndirect()) pageContentNums.add(v.asIndirect());
      });
  }

  for (let num = 1; num < n; num++) {
    let obj: mupdf.PDFObject;
    try {
      obj = doc.newIndirect(num);
      if (!obj.isStream()) continue;
    } catch {
      continue;
    }
    let len = 0;
    try {
      const raw = obj.readRawStream();
      len = raw.getLength();
      raw.destroy();
    } catch {
      continue;
    }
    const typ = obj.get("Type").isName() ? obj.get("Type").asName() : "";
    const sub = obj.get("Subtype").isName() ? obj.get("Subtype").asName() : "";
    if (sub === "Image") {
      images += len;
      imageCount++;
    } else if (
      fontStreamNums.has(num) ||
      typ === "Font" ||
      sub === "Type1C" ||
      sub === "CIDFontType0C" ||
      sub === "OpenType"
    ) {
      fonts += len;
      fontCount++;
    } else if (typ === "EmbeddedFile") {
      attachments += len;
      attachmentCount++;
    } else if (typ === "Metadata") {
      metadata += len;
    } else if (pageContentNums.has(num) || sub === "Form") {
      streams += len;
    } else {
      streams += len;
    }
  }

  const accounted = images + fonts + streams + metadata + attachments;
  return {
    totalBytes,
    images,
    fonts,
    streams,
    metadata,
    attachments,
    other: Math.max(0, totalBytes - accounted),
    imageCount,
    fontCount,
    attachmentCount,
  };
}

/**
 * Advanced offline optimiser: image reduction, font subsetting, linearisation (Fast Web View) and selective
 * removal of metadata, attachments, bookmarks, thumbnails and JavaScript. Does not change the open document.
 */
export function exportOptimized(ctx: EngineContext, opts: OptimizeOptions): OptimizeResult {
  const original = ctx.engine.peekBytes();
  const d = scratch(ctx, original);
  let images = 0;

  try {
    if (opts.level !== "none") {
      const cfg = { light: { px: 2600, q: 85 }, medium: { px: 1800, q: 72 }, strong: { px: 1200, q: 55 } }[opts.level];
      const n = d.countObjects();
      for (let num = 1; num < n; num++) {
        let obj: mupdf.PDFObject;
        try {
          obj = d.newIndirect(num);
          if (!obj.isStream()) continue;
        } catch {
          continue;
        }
        const sub = obj.get("Subtype");
        if (sub.isNull() || sub.asName() !== "Image") continue;
        if (obj.get("ImageMask").isBoolean() && obj.get("ImageMask").asBoolean()) continue;
        if (obj.get("Mask").isArray()) continue;
        let img: mupdf.Image | undefined,
          p0: mupdf.Pixmap | undefined,
          p1: mupdf.Pixmap | undefined,
          p2: mupdf.Pixmap | undefined;
        try {
          const w = obj.get("Width").asNumber(),
            h = obj.get("Height").asNumber();
          const raw = obj.readRawStream();
          const rawLen = raw.getLength();
          raw.destroy();
          if (rawLen < 60_000) continue;
          img = d.loadImage(obj);
          p0 = img.toPixmap();
          const gray = p0.getColorSpace()?.isGray() === true;
          p1 = p0.convertToColorSpace(gray ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB, false);
          p0.destroy();
          p0 = undefined;
          const big = Math.max(w, h);
          let nw = w,
            nh = h;
          if (big > cfg.px) {
            const s = cfg.px / big;
            nw = Math.max(1, Math.round(w * s));
            nh = Math.max(1, Math.round(h * s));
            p2 = p1.warp(
              [
                [0, 0],
                [w, 0],
                [w, h],
                [0, h],
              ],
              nw,
              nh,
            );
          }
          const jpg = (p2 ?? p1).asJPEG(cfg.q);
          if (jpg.length >= rawLen * 0.9) continue;
          obj.writeRawStream(jpg);
          obj.put("Filter", d.newName("DCTDecode"));
          obj.delete("DecodeParms");
          obj.delete("Decode");
          obj.put("Width", nw);
          obj.put("Height", nh);
          obj.put("ColorSpace", d.newName(gray ? "DeviceGray" : "DeviceRGB"));
          obj.put("BitsPerComponent", 8);
          images++;
        } catch {
          /* image in an unsupported format: stays as it is */
        } finally {
          p2?.destroy();
          p1?.destroy();
          p0?.destroy();
          img?.destroy();
        }
      }
    }

    if (opts.subsetFonts) {
      try {
        d.subsetFonts();
      } catch {
        /* goes on without subsetting if some font fails */
      }
    }

    const trailer = d.getTrailer();
    const root = trailer.get("Root").resolve();
    const pc = d.countPages();

    if (opts.stripMetadata) {
      trailer.delete("Info");
      if (root.isDictionary()) root.delete("Metadata");
      for (let i = 0; i < pc; i++) d.findPage(i).delete("Metadata");
    }
    if (opts.stripAttachments) {
      try {
        for (const key of Object.keys(d.getEmbeddedFiles())) d.deleteEmbeddedFile(key);
      } catch {
        /* no attachments */
      }
      if (root.isDictionary()) root.delete("AF");
      for (let i = 0; i < pc; i++) d.findPage(i).delete("AF");
    }
    if (opts.stripBookmarks && root.isDictionary()) {
      root.delete("Outlines");
    }
    if (opts.stripThumbnails) {
      for (let i = 0; i < pc; i++) d.findPage(i).delete("Thumb");
    }
    if (opts.stripJavaScript) {
      if (root.isDictionary()) {
        const names = root.get("Names");
        if (names.isDictionary()) names.delete("JavaScript");
        root.delete("OpenAction");
        root.delete("AA");
      }
      for (let i = 0; i < pc; i++) d.findPage(i).delete("AA");
    }

    const garbage = opts.deduplicate ? "garbage=deduplicate" : "garbage=compact";
    const saveOpts = `${garbage},compress,compress-fonts,compress-images,objstms`;
    let buf: mupdf.Buffer;
    try {
      buf = d.saveToBuffer(saveOpts);
    } catch {
      buf = d.saveToBuffer(SAVE_OPTIONS);
    }
    let bytes: Uint8Array = new Uint8Array(buf.asUint8Array());
    buf.destroy();
    const structural = !!(
      opts.stripMetadata ||
      opts.stripAttachments ||
      opts.stripBookmarks ||
      opts.stripThumbnails ||
      opts.stripJavaScript
    );
    if (!structural && bytes.length >= original.length) bytes = original;
    return { bytes, before: original.length, after: bytes.length, images };
  } finally {
    d.destroy();
  }
}
