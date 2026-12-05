import * as mupdf from "mupdf";
import { appendContent, n3 } from "../content.ts";
import type { EngineContext } from "../context.ts";
import type { Recognizer } from "../engine-types.ts";
import { preprocessPixelsForOcr, type QuarterTurn, rotatePixels90, unrotateOcrBox } from "../ocr-prep.ts";
import type { DocInfo } from "../types.ts";
import { encodeLineOps } from "./editing-fonts.ts";

// ---------- OCR ----------

/** Does the page look scanned? (almost no extractable text) */
export function needsOcr(ctx: EngineContext, index: number): boolean {
  const chars = ctx.engine.pageText(index).reduce((s, b) => s + b.lines.reduce((t, l) => t + l.chars.length, 0), 0);
  return chars < 20;
}

/**
 * Recognises the page (with optional preprocessing: 0°/90°/180°/270° auto-orientation,
 * local shadow removal, contrast and fine ±6° straightening) and adds invisible searchable text.
 */
export async function ocrPage(
  ctx: EngineContext,
  index: number,
  recognize: Recognizer,
  dpi = 300,
  cleanup = true,
): Promise<{
  words: number;
  deskewDeg: number;
  enhanced: boolean;
  shadowRemoved: boolean;
  orientedDeg: QuarterTurn;
  info: DocInfo;
}> {
  const scale = dpi / 72;
  const doc = ctx.d();
  const page = doc.loadPage(index);
  const pix = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
  let rawRgb: Uint8Array;
  let imgW = pix.getWidth();
  let imgH = pix.getHeight();
  let png: Uint8Array | null = null;
  try {
    rawRgb = new Uint8Array(pix.getPixels());
    if (!cleanup && !recognize.recognizeRgb) png = new Uint8Array(pix.asPNG());
  } finally {
    pix.destroy();
    page.destroy();
  }

  let orientedDeg: QuarterTurn = 0;
  let deskewDeg = 0;
  let enhanced = false;
  let shadowRemoved = false;
  let ocrBuf: Uint8Array = rawRgb;
  let ocrComps = 3;

  if (cleanup) {
    // 1. Neural auto-orientation (0°/90°/180°/270°) when the engine supports it
    if (recognize.detectOrientation) {
      const ori = await recognize.detectOrientation(rawRgb, imgW, imgH, 3);
      if (ori.fixCwDeg !== 0 && ori.confidence >= 0.7) {
        const rot = rotatePixels90(rawRgb, imgW, imgH, 3, ori.fixCwDeg);
        rawRgb = rot.pixels;
        imgW = rot.width;
        imgH = rot.height;
        orientedDeg = ori.fixCwDeg;
      }
    }
    // 2. Local shadow removal + adaptive contrast + fine ±6° deskew
    const prep = preprocessPixelsForOcr(rawRgb, imgW, imgH, 3);
    png = prep.png;
    ocrBuf = prep.gray;
    ocrComps = 1;
    imgW = prep.width;
    imgH = prep.height;
    deskewDeg = prep.deskewDeg;
    enhanced = prep.enhanced;
    shadowRemoved = prep.shadowRemoved;
  }

  const recognized = recognize.recognizeRgb
    ? await recognize.recognizeRgb(ocrBuf, imgW, imgH, ocrComps)
    : await recognize(png!);
  const rawWords = recognized.filter((w) => w.text.trim() && (w.confidence ?? 100) >= 30);
  const words =
    Math.abs(deskewDeg) >= 0.25
      ? rawWords.map((w) => ({ ...w, bbox: unrotateOcrBox(w.bbox, imgW, imgH, deskewDeg) }))
      : rawWords;
  // recognition takes seconds: if another document was opened meanwhile, do not write to it
  if (ctx.doc !== doc) throw new Error(ctx.t("engine.ocrDocumentChanged"));
  if (!words.length && orientedDeg === 0) {
    return { words: 0, deskewDeg, enhanced, shadowRemoved, orientedDeg, info: ctx.engine.info() };
  }

  ctx.op("OCR", () => {
    if (orientedDeg !== 0) {
      const obj = doc.findPage(index);
      const cur = obj.getInheritable("Rotate");
      const val = cur.isNull() ? 0 : cur.asNumber();
      obj.put("Rotate", (((val + orientedDeg) % 360) + 360) % 360);
    }
    if (!words.length) return;
    const pNow = doc.loadPage(index);
    const [bx0, by0] = pNow.getBounds();
    pNow.destroy();
    const fonts: Record<string, mupdf.PDFObject> = {};
    let ops = "BT\n3 Tr\n";
    for (const w of words) {
      const x0 = w.bbox[0] / scale + bx0,
        y0 = w.bbox[1] / scale + by0;
      const x1 = w.bbox[2] / scale + bx0,
        y1 = w.bbox[3] / scale + by0;
      const h = y1 - y0;
      const size = Math.max(4, h * 0.95);
      const enc = encodeLineOps(ctx, w.text, "Helvetica", size, fonts);
      const tz = enc.width > 0 ? (100 * (x1 - x0)) / enc.width : 100;
      ops += `${n3(tz)} Tz\n1 0 0 -1 ${n3(x0)} ${n3(y1 - h * 0.2)} Tm ${enc.ops}\n`;
    }
    ops += "ET";
    appendContent(ctx, index, ops, fonts);
  });
  return { words: words.length, deskewDeg, enhanced, shadowRemoved, orientedDeg, info: ctx.engine.info() };
}
