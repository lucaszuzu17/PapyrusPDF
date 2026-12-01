import * as mupdf from "mupdf";
import { compareDocuments } from "../compare.ts";
import type { EngineContext } from "../context.ts";
import { buildDocx, type DocxImage, type DocxPage, type DocxPara, type DocxRun } from "../docx.ts";
import { fontStyle } from "../fontname.ts";
import { toRGB } from "../geometry.ts";
import { buildCsv } from "../tables.ts";
import type { CompareReport, Rect, RGB, TextBlock } from "../types.ts";
import { pageHasRecoveredType3, type3ForFont } from "./render-text.ts";

/** Extracts tables/tabular data of every page as CSV (`;` separator, compatible with Excel). */
export function exportCsv(ctx: EngineContext): string {
  const n = ctx.d().countPages();
  const pages: TextBlock[][] = [];
  for (let i = 0; i < n; i++) pages.push(ctx.engine.pageText(i));
  return buildCsv(pages, ctx.lang);
}

/** Compares the open document with another PDF (text line by line + visual map of differences). */
export function comparePdf(
  ctx: EngineContext,
  otherBytes: Uint8Array,
  otherName = ctx.t("engine.otherPdf"),
): CompareReport {
  let other: mupdf.PDFDocument | null = null;
  try {
    other = mupdf.Document.openDocument(otherBytes, "application/pdf").asPDF();
  } catch {
    /* handled below */
  }
  if (!other) throw new Error(ctx.t("engine.compareInvalidPdf"));
  if (other.needsPassword()) {
    other.destroy();
    throw new Error(ctx.t("engine.compareProtected"));
  }
  try {
    return compareDocuments(ctx.d(), other, ctx.title || ctx.t("engine.currentDocument"), otherName);
  } finally {
    other.destroy();
  }
}

// ---------- converter ----------

/** Text of every page (for "Convert → Text"). */
export function exportText(ctx: EngineContext): string {
  const n = ctx.d().countPages();
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    if (pageHasRecoveredType3(ctx, i)) {
      const t = ctx.engine
        .pageText(i)
        .map((b) => b.lines.map((l) => l.text.trimEnd()).join("\n"))
        .join("\n\n");
      parts.push(t.trimEnd());
      continue;
    }
    const page = ctx.d().loadPage(i);
    const st = page.toStructuredText("preserve-whitespace");
    parts.push(
      st
        .asText()
        .replace(/[ \t]+\n/g, "\n")
        .trimEnd(),
    );
    st.destroy();
    page.destroy();
  }
  return `${parts.join("\n\n").replace(/\r?\n/g, "\r\n")}\r\n`;
}

/** Word document (.docx) with the text, the basic formatting and the images of each page. */
export function exportDocx(ctx: EngineContext, progress?: (done: number, total: number) => void): Uint8Array {
  const n = ctx.d().countPages();
  const pages: DocxPage[] = [];
  for (let i = 0; i < n; i++) {
    progress?.(i, n);
    pages.push(docxPage(ctx, i));
  }
  progress?.(n, n);
  return buildDocx(pages, ctx.d().getMetaData("info:Title") || ctx.title);
}

function docxPage(ctx: EngineContext, index: number): DocxPage {
  const page = ctx.d().loadPage(index);
  const [px0, py0, px1, py1] = page.getBounds();
  const W = px1 - px0,
    H = py1 - py0;
  type Ch = { c: string; font: string; bold: boolean; italic: boolean; size: number; color: RGB };
  type Ln = { bbox: Rect; chars: Ch[] };
  type Blk = { bbox: Rect; lines: Ln[] };
  type Img = { bbox: Rect; data: Uint8Array; ext: "png" | "jpeg" };
  const texts: Blk[] = [];
  const images: Img[] = [];
  let block: Blk | null = null;
  let line: Ln | null = null;
  const st = page.toStructuredText("preserve-whitespace,preserve-images");
  st.walk({
    onImageBlock(bbox, _m, image) {
      const r = bbox as Rect;
      if (r[2] - r[0] < 6 || r[3] - r[1] < 6) return;
      const out = imageForDocx(image);
      if (out) images.push({ bbox: r, ...out });
    },
    beginTextBlock(bbox) {
      block = { bbox: bbox as Rect, lines: [] };
    },
    beginLine(bbox) {
      line = { bbox: bbox as Rect, chars: [] };
    },
    onChar: (c, _o, font, size, _q, color) => {
      if (!line) return;
      const rawFname = font.getName();
      const t3 = type3ForFont(ctx, rawFname);
      let ch = c,
        fname = rawFname,
        bold = font.isBold();
      if (t3) {
        const cp0 = c.codePointAt(0) ?? 0;
        const isEmpty =
          cp0 === 0xfffd || t3.info.emptyCodes.has(cp0) || (t3.info.needsRecovery && !t3.info.codeToGlyphName.has(cp0));
        if (isEmpty) {
          if (line.chars.length && line.chars[line.chars.length - 1].c !== " ") {
            line.chars.push({
              c: " ",
              font: "Helvetica",
              bold: false,
              italic: false,
              size,
              color: toRGB(color as number[]),
            });
          }
          return;
        }
        ch = t3.rec?.codeToChar.get(cp0) ?? c;
        bold = t3.rec?.boldCodes.has(cp0) ?? false;
        fname = bold ? "Helvetica-Bold" : "Helvetica";
      }
      line.chars.push({ c: ch, font: fname, bold, italic: font.isItalic(), size, color: toRGB(color as number[]) });
    },
    endLine() {
      if (block && line) {
        while (line.chars.length && line.chars[line.chars.length - 1].c === " ") line.chars.pop();
        if (line.chars.some((x) => x.c.trim())) block.lines.push(line);
      }
      line = null;
    },
    endTextBlock() {
      if (block?.lines.length) texts.push(block);
      block = null;
    },
  });
  st.destroy();
  page.destroy();

  const all = [...texts.map((t) => t.bbox), ...images.map((i) => i.bbox)];
  const clamp = (v: number) => Math.min(90, Math.max(18, v));
  const margins = all.length
    ? {
        left: clamp(Math.min(...all.map((b) => b[0])) - px0),
        top: clamp(Math.min(...all.map((b) => b[1])) - py0),
        right: clamp(px1 - Math.max(...all.map((b) => b[2]))),
        bottom: 36,
      }
    : { left: 72, top: 72, right: 72, bottom: 72 };
  const contentW = Math.max(72, W - margins.left - margins.right);
  const left = px0 + margins.left;
  const centerX = left + contentW / 2;

  // images enter the flow before the first text block that starts below them
  type Item = { kind: "t"; b: Blk } | { kind: "i"; b: Img };
  const flow: Item[] = texts.map((b) => ({ kind: "t" as const, b }));
  for (const img of [...images].sort((a, b) => a.bbox[1] - b.bbox[1])) {
    const at = flow.findIndex((it) => it.b.bbox[1] > img.bbox[1] + 1);
    flow.splice(at < 0 ? flow.length : at, 0, { kind: "i", b: img });
  }

  const items: (DocxPara | DocxImage)[] = [];
  let bottom = py0 + margins.top;
  for (const it of flow) {
    const r = it.b.bbox;
    const spaceBefore = Math.min(144, Math.max(0, r[1] - bottom));
    const indent = Math.max(0, r[0] - left);
    bottom = Math.max(bottom, r[3]);
    if (it.kind === "i") {
      let w = r[2] - r[0],
        h = r[3] - r[1];
      if (w > contentW) {
        h *= contentW / w;
        w = contentW;
      }
      const maxH = H - margins.top - margins.bottom - 24;
      if (h > maxH) {
        w *= maxH / h;
        h = maxH;
      }
      items.push({
        kind: "img",
        data: it.b.data,
        ext: it.b.ext,
        width: w,
        height: h,
        indent: Math.max(0, Math.min(indent, contentW - w)),
        spaceBefore,
      });
      continue;
    }
    const lines = it.b.lines;
    const runs: DocxRun[] = [];
    const push = (c: Ch, text: string) => {
      const fs = fontStyle(c.font);
      const run: DocxRun = {
        text,
        family: fs.family,
        size: Math.round(c.size * 2) / 2,
        color: c.color,
        bold: c.bold || fs.bold,
        italic: c.italic || fs.italic,
      };
      const last = runs[runs.length - 1];
      if (
        last &&
        last.family === run.family &&
        last.size === run.size &&
        last.bold === run.bold &&
        last.italic === run.italic &&
        last.color.join() === run.color.join()
      )
        last.text += text;
      else runs.push(run);
    };
    lines.forEach((ln, k) => {
      for (const c of ln.chars) push(c, c.c);
      if (k === lines.length - 1) return;
      // a short line ends the PDF paragraph there (break); a full line continues on the next one
      const last = ln.chars[ln.chars.length - 1];
      const text = ln.chars.map((c) => c.c).join("");
      if (r[2] - ln.bbox[2] > (ln.chars[0].size || 10) * 3) push(last, "\n");
      else if (!/[\s-]$/.test(text)) push(last, " ");
    });
    const tail = runs[runs.length - 1];
    if (tail) tail.text = tail.text.replace(/\s+$/, "");
    const align = alignOf(
      lines.map((l) => l.bbox),
      r,
      centerX,
      contentW,
      left,
    );
    items.push({
      kind: "p",
      runs: runs.filter((x) => x.text),
      indent: align === "left" || align === "both" ? indent : 0,
      spaceBefore,
      align,
    });
  }
  return { width: W, height: H, margins, items };
}

/** Alignment of a text block (for the .docx). */
function alignOf(lines: Rect[], block: Rect, centerX: number, contentW: number, left: number): DocxPara["align"] {
  if (!lines.length) return "left";
  const bw = block[2] - block[0];
  const mids = lines.map((l) => (l[0] + l[2]) / 2),
    rights = lines.map((l) => l[2]),
    lefts = lines.map((l) => l[0]);
  const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
  if (
    bw < contentW * 0.8 &&
    spread(mids) < 3 &&
    Math.abs((block[0] + block[2]) / 2 - centerX) < 15 &&
    (lines.length > 1 || block[0] - left > 20)
  )
    return "center";
  if (lines.length > 1 && spread(rights) < 2 && spread(lefts) > 6 && block[2] > left + contentW - 15) return "right";
  if (lines.length >= 3 && spread(rights.slice(0, -1)) < 1.5 && bw > contentW * 0.6) return "both";
  return "left";
}

/** Image of a structured text block → PNG (with transparency or black and white) or JPEG, at most 2400 px. */
function imageForDocx(image: mupdf.Image): { data: Uint8Array; ext: "png" | "jpeg" } | null {
  if (image.getImageMask()) return null;
  let p0: mupdf.Pixmap | undefined, p1: mupdf.Pixmap | undefined, p2: mupdf.Pixmap | undefined;
  try {
    p0 = image.toPixmap();
    const alpha = p0.getAlpha() > 0;
    const gray = p0.getColorSpace()?.isGray() === true;
    p1 = p0.convertToColorSpace(gray ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB, alpha);
    const w = p1.getWidth(),
      h = p1.getHeight(),
      big = Math.max(w, h);
    if (big > 2400) {
      const s = 2400 / big;
      p2 = p1.warp(
        [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ],
        Math.max(1, Math.round(w * s)),
        Math.max(1, Math.round(h * s)),
      );
    }
    const px = p2 ?? p1;
    const png = alpha || image.getBitsPerComponent() === 1;
    return { data: new Uint8Array(png ? px.asPNG() : px.asJPEG(85)), ext: png ? "png" : "jpeg" };
  } catch {
    return null;
  } finally {
    p2?.destroy();
    p1?.destroy();
    p0?.destroy();
  }
}
