import * as mupdf from "mupdf";
import { appendContent, n3, rg } from "../content.ts";
import type { EngineContext } from "../context.ts";
import { base14For, wrapMeasured } from "../encoding.ts";
import { fontStyle, isSymbolicFont } from "../fontname.ts";
import { type GlyphSource, normalizePdfText, originalSource } from "../fonts.ts";
import { pad } from "../geometry.ts";
import type { DocInfo, EditTextRequest, EditTextResult, Rect, RGB } from "../types.ts";
import { appendUnicodeFallbacks, base14Source, charsByFont, systemSource } from "./editing-fonts.ts";

// ---------- edit text ----------

/**
 * Replaces the text of an area (or inserts new text when `erase === false`):
 * removes only the text glyphs of the area (images and vectors stay) and writes the new text.
 * Each letter comes out, in this order of preference:
 * 1. in the very font embedded in the PDF, when it surely has the glyph (the part stays like the rest);
 * 2. in the same font installed in Windows, embedded in the PDF (only when some letter was missing);
 * 3. in one of the 14 standard PDF fonts (WinAnsi), similar to the original;
 * 4. in a generic Windows Unicode font (Segoe UI / Segoe UI Symbol / Cambria Math) for symbols outside WinAnsi.
 */
export function editText(ctx: EngineContext, req: EditTextRequest): EditTextResult {
  const used = { original: null as string | null, system: null as string | null, fallback: false, substituted: 0 };
  ctx.op(req.erase === false ? "Insert text" : "Edit text", () => {
    applyTextEdit(ctx, req, used);
  });
  return { info: ctx.engine.info(), fonts: used };
}

/** Internal implementation of text editing/insertion (may be called in a batch inside a single `this.op`). */
function applyTextEdit(
  ctx: EngineContext,
  req: EditTextRequest,
  used: { original: string | null; system: string | null; fallback: boolean; substituted: number },
): void {
  const page = ctx.d().loadPage(req.page);
  const text = normalizePdfText(req.text);
  const want = text.replace(/\n/g, "");
  const hasLatin = /[A-Za-zÀ-ÿ0-9]/.test(want);
  const symbolic = isSymbolicFont(req.font) && hasLatin;
  const effFont = symbolic ? "Helvetica" : req.font;

  // The original font is chosen before the redaction, which may take out of the page's resources
  // a font that only this part used (the object stays in the document).
  const seen = charsByFont(page).get(req.font) ?? new Set<string>();
  const orig = symbolic || req.erase === false ? null : originalSource(page.getObject(), req.font, want, seen);

  const targets =
    req.erase !== false ? (req.areas?.length ? req.areas.map((a) => pad(a, 0.2)) : [pad(req.area, 0.35)]) : [];
  const cropScale = 2;
  const cropMargin = 2.5;
  const snapRegion = (p: mupdf.PDFPage, r: Rect) => {
    const [bx0, by0, bx1, by1] = p.getBounds();
    const x0 = Math.max(bx0, r[0] - cropMargin);
    const y0 = Math.max(by0, r[1] - cropMargin);
    const x1 = Math.min(bx1, r[2] + cropMargin);
    const y1 = Math.min(by1, r[3] + cropMargin);
    const w = Math.max(1, Math.min(1200, Math.ceil((x1 - x0) * cropScale)));
    const h = Math.max(1, Math.min(400, Math.ceil((y1 - y0) * cropScale)));
    const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false);
    pix.clear(255);
    const m = mupdf.Matrix.concat(mupdf.Matrix.translate(-x0, -y0), mupdf.Matrix.scale(cropScale, cropScale));
    const dev = new mupdf.DrawDevice(mupdf.Matrix.identity, pix);
    try {
      p.run(dev, m);
      dev.close();
      return { w, h, rgb: new Uint8Array(pix.getPixels()) };
    } finally {
      pix.destroy();
    }
  };

  const beforeSnaps = targets.map((r) => snapRegion(page, r));

  if (req.erase !== false) {
    // If the rectangles were given line by line, redacts each line separately so as
    // not to erase text of neighbouring columns or cells.
    for (const r of targets) {
      const red = page.createAnnotation("Redact");
      red.setRect(r);
      red.update();
      red.applyRedaction(
        0,
        mupdf.PDFPage.REDACT_IMAGE_NONE,
        mupdf.PDFPage.REDACT_LINE_ART_NONE,
        mupdf.PDFPage.REDACT_TEXT_REMOVE,
      );
    }
  }
  page.destroy();

  // In scanned / rasterised PDFs with an invisible OCR layer (3 Tr), REDACT_TEXT_REMOVE
  // removes the invisible text but the original pixels of the image stay intact underneath.
  // We detect that by comparing before/after and cover the line with the local background colour of the page.
  const covers: { rect: Rect; bg: RGB }[] = [];
  let drawColor: RGB = req.color;
  if (targets.length) {
    const pageAfter = ctx.d().loadPage(req.page);
    try {
      const median = (arr: number[]) => {
        if (!arr.length) return 255;
        arr.sort((a, b) => a - b);
        return arr[arr.length >> 1];
      };
      const padPx = Math.round(cropMargin * cropScale);
      targets.forEach((r, idx) => {
        const bef = beforeSnaps[idx];
        const aft = snapRegion(pageAfter, r);
        if (bef.w !== aft.w || bef.h !== aft.h) return;
        const ix0 = Math.min(bef.w - 1, padPx);
        const iy0 = Math.min(bef.h - 1, padPx);
        const ix1 = Math.max(ix0 + 1, bef.w - padPx);
        const iy1 = Math.max(iy0 + 1, bef.h - padPx);
        let changed = 0;
        for (let y = iy0; y < iy1; y++) {
          for (let x = ix0; x < ix1; x++) {
            const o = (y * bef.w + x) * 3;
            if (
              Math.abs(bef.rgb[o] - aft.rgb[o]) +
                Math.abs(bef.rgb[o + 1] - aft.rgb[o + 1]) +
                Math.abs(bef.rgb[o + 2] - aft.rgb[o + 2]) >
              24
            ) {
              changed++;
            }
          }
        }
        if (changed > 0) return; // vector text was really erased: do not cover the background

        // Samples the outer ring (2 px border) to find the exact colour of the local background
        const rs: number[] = [],
          gs: number[] = [],
          bs: number[] = [];
        for (let y = 0; y < aft.h; y++) {
          for (let x = 0; x < aft.w; x++) {
            if (x >= ix0 && x < ix1 && y >= iy0 && y < iy1) continue;
            const o = (y * aft.w + x) * 3;
            rs.push(aft.rgb[o]);
            gs.push(aft.rgb[o + 1]);
            bs.push(aft.rgb[o + 2]);
          }
        }
        const bgR = median(rs),
          bgG = median(gs),
          bgB = median(bs);
        const bg: RGB = [bgR / 255, bgG / 255, bgB / 255];
        // Slightly larger horizontal slack (2 pt) to cover a possible right edge of OCR boxes
        covers.push({ rect: [r[0] - 1.5, r[1] - 0.9, r[2] + 2.2, r[3] + 0.9], bg });

        // If the OCR text came in the default black over a dark background (e.g. the purple header of Vivo),
        // use the colour with most contrast inside the area (typically white).
        const bgLum = (0.299 * bgR + 0.587 * bgG + 0.114 * bgB) / 255;
        if (idx === 0 && bgLum < 0.45 && req.color[0] === 0 && req.color[1] === 0 && req.color[2] === 0) {
          let bestDist = 0,
            bestRgb: RGB = [1, 1, 1];
          for (let y = iy0; y < iy1; y++) {
            for (let x = ix0; x < ix1; x++) {
              const o = (y * aft.w + x) * 3;
              const d = Math.abs(aft.rgb[o] - bgR) + Math.abs(aft.rgb[o + 1] - bgG) + Math.abs(aft.rgb[o + 2] - bgB);
              if (d > bestDist) {
                bestDist = d;
                bestRgb = [aft.rgb[o] / 255, aft.rgb[o + 1] / 255, aft.rgb[o + 2] / 255];
              }
            }
          }
          if (bestDist > 120) drawColor = bestRgb;
          else drawColor = [1, 1, 1];
        }
      });
    } finally {
      pageAfter.destroy();
    }
  }

  const b14 = base14Source(ctx, base14For(effFont));
  const sources: GlyphSource[] = orig ? [orig] : [];
  const missing = [...new Set(want)].filter((ch) => !orig?.glyph(ch));
  // Arial, Times and Courier have equivalents among the standard fonts: not worth embedding the Windows ones
  const standard = ["Arial", "Times New Roman", "Courier New"].includes(fontStyle(effFont).family);
  if (missing.length && !(standard && missing.every((ch) => b14.glyph(ch)))) {
    const sys = systemSource(ctx, effFont);
    if (sys && missing.some((ch) => sys.glyph(ch))) sources.push(sys);
  }
  sources.push(b14);
  // For characters still missing (Unicode symbols outside WinAnsi such as ✓, →, ≤, ▪, Ω),
  // turn to wide Windows Unicode fonts instead of replacing them with "?".
  appendUnicodeFallbacks(ctx, sources, want, effFont);

  const pick = (ch: string) => {
    for (const s of sources) {
      const g = s.glyph(ch);
      if (g) return { s, g, sub: false };
    }
    return { s: b14, g: b14.glyph("?")!, sub: true };
  };
  const measure = (t: string) => ([...t].reduce((w, ch) => w + pick(ch).g.w, 0) / 1000) * req.size;
  const lines = wrapMeasured(text, measure, req.maxWidth);
  const lh = req.lineHeight ?? req.size * 1.2;
  const boxW = req.maxWidth ?? Math.max(0, req.area[2] - req.area[0]);
  const align = req.align ?? "left";
  const fonts: Record<string, mupdf.PDFObject> = {};
  let ops = "";
  for (const c of covers) {
    const [x0, y0, x1, y1] = c.rect;
    ops += `${rg(c.bg)}\n${n3(x0)} ${n3(y0)} ${n3(x1 - x0)} ${n3(y1 - y0)} re f\n`;
  }
  const hasText = lines.some((ln) => ln.trim().length > 0);
  if (hasText) {
    ops += `BT\n${rg(drawColor)}\n`;
    lines.forEach((ln, k) => {
      const lw = measure(ln);
      const dx = align === "center" && boxW > lw ? (boxW - lw) / 2 : align === "right" && boxW > lw ? boxW - lw : 0;
      ops += `1 0 0 -1 ${n3(req.origin[0] + dx)} ${n3(req.origin[1] + k * lh)} Tm\n`;
      let cur: GlyphSource | null = null,
        hex = "";
      const flush = () => {
        if (cur && hex) ops += `/${cur.key} ${n3(req.size)} Tf <${hex}> Tj\n`;
        hex = "";
      };
      for (const ch of ln) {
        const { s, g, sub } = pick(ch);
        if (s !== cur) {
          flush();
          cur = s;
        }
        hex += g.code.toString(16).padStart(s.twoByte ? 4 : 2, "0");
        fonts[s.key] = s.ref;
        if (!ch.trim()) continue;
        if (sub) {
          used.substituted++;
          used.fallback = true;
        } else if (s.kind === "original") used.original = s.label;
        else if (s.kind === "system") used.system ??= s.label;
        else used.fallback = true;
      }
      flush();
    });
    ops += "ET";
  }
  if (ops) appendContent(ctx, req.page, ops, fonts);
}

/**
 * Finds and replaces text in the whole document (or in a single page), in a single "Undo".
 * Preserves the original font, size, colour and position using the same Unicode engine as `editText`.
 */
export function replaceText(
  ctx: EngineContext,
  needle: string,
  replacement: string,
  opts: { page?: number; matchCase?: boolean } = {},
): { count: number; pages: number; info: DocInfo } {
  if (!needle) return { count: 0, pages: 0, info: ctx.engine.info() };
  const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(esc, opts.matchCase ? "g" : "gi");
  const n = ctx.d().countPages();
  const targetPages = opts.page !== undefined ? [opts.page] : Array.from({ length: n }, (_, i) => i);
  const edits: EditTextRequest[] = [];
  let count = 0;
  const touchedPages = new Set<number>();

  for (const pi of targetPages) {
    if (pi < 0 || pi >= n) continue;
    for (const b of ctx.engine.pageText(pi)) {
      for (const l of b.lines) {
        const norm = normalizePdfText(l.text);
        const matches = norm.match(re);
        if (!matches?.length) continue;
        const next = norm.replace(re, () => replacement);
        if (next === norm) continue;
        count += matches.length;
        touchedPages.add(pi);
        edits.push({
          page: pi,
          area: l.bbox,
          areas: [l.bbox],
          text: next,
          origin: l.origin,
          size: l.size,
          color: l.color,
          font: l.font,
        });
      }
    }
  }

  if (edits.length) {
    const used = { original: null as string | null, system: null as string | null, fallback: false, substituted: 0 };
    ctx.op("Replace text", () => {
      for (const req of edits) applyTextEdit(ctx, req, used);
    });
  }
  return { count, pages: touchedPages.size, info: ctx.engine.info() };
}
