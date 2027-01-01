import * as mupdf from "mupdf";
import { appendContent, n3 } from "../content.ts";
import type { EngineContext } from "../context.ts";
import { winAnsiByte } from "../encoding.ts";
import type { OcrWord, Recognizer } from "../engine-types.ts";
import { normalizePdfText } from "../fonts.ts";
import { OcrCancelledError } from "../ocr-paddle.ts";
import { preprocessPixelsForOcr, type QuarterTurn, unrotateOcrBox } from "../ocr-prep.ts";
import { assertPageRenderBudget, MAX_DPI, MAX_PIXMAP_DIM, OCR_MAX_PIXELS } from "../render-limits.ts";
import type { DocInfo } from "../types.ts";
import { base14Source, encodeLineOps } from "./editing-fonts.ts";

// ---------- OCR ----------

const EARLY_STOP = Symbol("ocr-needs-stop");

/** Does the page look scanned? Early-exits as soon as 20 non-whitespace glyphs are seen. */
export function needsOcr(ctx: EngineContext, index: number): boolean {
  const page = ctx.d().loadPage(index);
  const st = page.toStructuredText("");
  let chars = 0;
  try {
    st.walk({
      onChar(c) {
        if (c !== "\uFFFD" && c.trim().length > 0) {
          if (++chars >= 20) throw EARLY_STOP;
        }
      },
    });
  } catch (e) {
    if (e !== EARLY_STOP) throw e;
  } finally {
    st.destroy();
    page.destroy();
  }
  return chars < 20;
}

export type CancellableRecognizeRgb = (
  rgb: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  comps?: number,
  isCancelled?: () => boolean,
) => Promise<OcrWord[]>;

export interface PreparedOcrPage {
  doc: mupdf.PDFDocument;
  index: number;
  scale: number;
  buf: Uint8Array;
  png: Uint8Array | null;
  width: number;
  height: number;
  comps: number;
  orientedDeg: QuarterTurn;
  deskewDeg: number;
  enhanced: boolean;
  shadowRemoved: boolean;
}

export interface OcrPageResult {
  words: number;
  deskewDeg: number;
  enhanced: boolean;
  shadowRemoved: boolean;
  orientedDeg: QuarterTurn;
  info: DocInfo;
}

/**
 * Stage 1 of OCR (MuPDF rasterization + orientation probe + preprocessing).
 * Separated from recognition so a worker pipeline can prepare page N+1 while inferring page N.
 */
export async function prepareOcrPage(
  ctx: EngineContext,
  index: number,
  dpi = 300,
  cleanup = true,
  opts: {
    needPng: boolean;
    detectOrientation?: Recognizer["detectOrientation"];
    isCancelled?: () => boolean;
  } = { needPng: false },
): Promise<PreparedOcrPage> {
  if (opts.isCancelled?.()) throw new OcrCancelledError();
  if (!Number.isFinite(dpi) || dpi <= 0 || dpi > MAX_DPI) {
    throw new Error(ctx.t("main.engineBadArguments"));
  }
  const scale = dpi / 72;
  const doc = ctx.d();

  // Validate pre-allocation pixel budget before creating any MuPDF Pixmap (H3).
  const boundsPage = doc.loadPage(index);
  let bounds: [number, number, number, number];
  try {
    bounds = boundsPage.getBounds() as [number, number, number, number];
  } finally {
    boundsPage.destroy();
  }
  assertPageRenderBudget(bounds, scale, OCR_MAX_PIXELS, MAX_PIXMAP_DIM, ctx.lang);

  let orientedDeg: QuarterTurn = 0;
  if (cleanup && opts.detectOrientation) {
    // Fast 72 DPI RGB probe for PP-LCNet DocOri (224x224 input), avoiding a 26 MB 300 DPI RGB render + 157 ms rotation.
    const probePage = doc.loadPage(index);
    const probePix = probePage.toPixmap(mupdf.Matrix.scale(1, 1), mupdf.ColorSpace.DeviceRGB, false, true);
    let probeRgb: Uint8Array;
    const probeW = probePix.getWidth();
    const probeH = probePix.getHeight();
    try {
      probeRgb = new Uint8Array(probePix.getPixels());
    } finally {
      probePix.destroy();
      probePage.destroy();
    }
    if (opts.isCancelled?.()) throw new OcrCancelledError();
    const ori = await opts.detectOrientation(probeRgb, probeW, probeH, 3);
    if (ori.fixCwDeg !== 0 && ori.confidence >= 0.7) orientedDeg = ori.fixCwDeg;
    if (opts.isCancelled?.()) throw new OcrCancelledError();
  }

  // When cleanup is on, render directly to 1-channel DeviceGray (3x less memory & faster raster) with exact rotation.
  const useGray = cleanup;
  const matrix =
    orientedDeg !== 0
      ? mupdf.Matrix.concat(mupdf.Matrix.scale(scale, scale), mupdf.Matrix.rotate(orientedDeg))
      : mupdf.Matrix.scale(scale, scale);
  const page = doc.loadPage(index);
  const pix = page.toPixmap(matrix, useGray ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB, false, true);
  let rawBuf: Uint8Array;
  let imgW = pix.getWidth();
  let imgH = pix.getHeight();
  let png: Uint8Array | null = null;
  try {
    rawBuf = new Uint8Array(pix.getPixels());
    if (!cleanup && opts.needPng) png = new Uint8Array(pix.asPNG());
  } finally {
    pix.destroy();
    page.destroy();
  }

  if (opts.isCancelled?.()) throw new OcrCancelledError();

  let deskewDeg = 0;
  let enhanced = false;
  let shadowRemoved = false;
  let ocrBuf = rawBuf;
  let ocrComps = useGray ? 1 : 3;

  if (cleanup) {
    const prep = preprocessPixelsForOcr(rawBuf, imgW, imgH, ocrComps, false, opts.needPng);
    png = opts.needPng ? prep.png : null;
    ocrBuf = prep.gray;
    ocrComps = 1;
    imgW = prep.width;
    imgH = prep.height;
    deskewDeg = prep.deskewDeg;
    enhanced = prep.enhanced;
    shadowRemoved = prep.shadowRemoved;
  }

  return {
    doc,
    index,
    scale,
    buf: ocrBuf,
    png,
    width: imgW,
    height: imgH,
    comps: ocrComps,
    orientedDeg,
    deskewDeg,
    enhanced,
    shadowRemoved,
  };
}

/**
 * Stage 2 of OCR (filters recognized words, unrotates deskew coordinates, and embeds the invisible 3 Tr text layer).
 */
export function commitOcrPage(
  ctx: EngineContext,
  prep: PreparedOcrPage,
  recognized: OcrWord[],
  isCancelled?: () => boolean,
): OcrPageResult {
  if (isCancelled?.()) throw new OcrCancelledError();
  // Recognition takes time: if another document was opened meanwhile, do not write to it.
  if (ctx.doc !== prep.doc) throw new Error(ctx.t("engine.ocrDocumentChanged"));

  const rawWords = recognized.filter((w) => w.text.trim() && (w.confidence ?? 100) >= 30);
  const words =
    Math.abs(prep.deskewDeg) >= 0.25
      ? rawWords.map((w) => ({ ...w, bbox: unrotateOcrBox(w.bbox, prep.width, prep.height, prep.deskewDeg) }))
      : rawWords;

  if (!words.length && prep.orientedDeg === 0) {
    return {
      words: 0,
      deskewDeg: prep.deskewDeg,
      enhanced: prep.enhanced,
      shadowRemoved: prep.shadowRemoved,
      orientedDeg: prep.orientedDeg,
      info: ctx.engine.info(),
    };
  }

  const { doc, index, scale, orientedDeg } = prep;
  ctx.op("OCR", () => {
    if (orientedDeg !== 0) {
      const obj = doc.findPage(index);
      const cur = obj.getInheritable("Rotate");
      const val = cur.isNull() ? 0 : cur.asNumber();
      obj.put("Rotate", (((val + orientedDeg) % 360) + 360) % 360);
    }
    if (words.length) {
      const pNow = doc.loadPage(index);
      const [bx0, by0] = pNow.getBounds();
      pNow.destroy();
      const fonts: Record<string, mupdf.PDFObject> = {};
      // Hoist the Base-14 Helvetica lookup once per page instead of repeating it for every recognized word.
      const helv = base14Source(ctx, "Helvetica");
      const parts: string[] = ["BT\n3 Tr\n"];

      for (const w of words) {
        const x0 = w.bbox[0] / scale + bx0;
        const y0 = w.bbox[1] / scale + by0;
        const x1 = w.bbox[2] / scale + bx0;
        const y1 = w.bbox[3] / scale + by0;
        const h = y1 - y0;
        const size = Math.max(4, h * 0.95);
        const clean = normalizePdfText(w.text).replace(/\n/g, " ");

        // Fast WinAnsi path covers virtually all PT/EN/ES words without rebuilding fallback font chains.
        let allWinAnsi = true;
        let hex = "";
        let wUnits = 0;
        for (const ch of clean) {
          if (winAnsiByte(ch) === null) {
            allWinAnsi = false;
            break;
          }
          const g = helv.glyph(ch);
          if (!g) {
            allWinAnsi = false;
            break;
          }
          hex += g.code.toString(16).padStart(2, "0");
          wUnits += g.w;
        }

        let lineOps: string;
        let lineWidth: number;
        if (allWinAnsi && hex) {
          fonts[helv.key] = helv.ref;
          lineOps = `/${helv.key} ${n3(size)} Tf <${hex}> Tj`;
          lineWidth = (wUnits / 1000) * size;
        } else {
          const enc = encodeLineOps(ctx, w.text, "Helvetica", size, fonts);
          lineOps = enc.ops;
          lineWidth = enc.width;
        }
        const tz = lineWidth > 0 ? (100 * (x1 - x0)) / lineWidth : 100;
        parts.push(`${n3(tz)} Tz\n1 0 0 -1 ${n3(x0)} ${n3(y1 - h * 0.2)} Tm ${lineOps}\n`);
      }
      parts.push("ET");
      appendContent(ctx, index, parts.join(""), fonts);
    }
    if (ctx.signed) ctx.needsFullRewrite = true;
  });

  return {
    words: words.length,
    deskewDeg: prep.deskewDeg,
    enhanced: prep.enhanced,
    shadowRemoved: prep.shadowRemoved,
    orientedDeg: prep.orientedDeg,
    info: ctx.engine.info(),
  };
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
  isCancelled?: () => boolean,
): Promise<OcrPageResult> {
  const prep = await prepareOcrPage(ctx, index, dpi, cleanup, {
    needPng: !recognize.recognizeRgb,
    detectOrientation: recognize.detectOrientation,
    isCancelled,
  });
  const recognized = recognize.recognizeRgb
    ? await (recognize.recognizeRgb as CancellableRecognizeRgb)(
        prep.buf,
        prep.width,
        prep.height,
        prep.comps,
        isCancelled,
      )
    : await recognize(prep.png!);
  return commitOcrPage(ctx, prep, recognized, isCancelled);
}
