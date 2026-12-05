// Export of the comment summary (Markdown, CSV and PDF).
import * as mupdf from "mupdf";
import { csvCell } from "../shared/csv.ts";
import { formatDate, type I18nKey, translate, type UiLang } from "../shared/i18n.ts";
import type { CommentSummaryItem, Rect, TextBlock } from "./types.ts";

// ---------- extraction of the text under an annotation (comment summary) ----------

/** Returns the page text that falls inside an annotation's rectangle (highlight, underline, strikeout…). */
export function extractTextInRect(blocks: TextBlock[], rect: Rect): string {
  const lines: string[] = [];
  const [rx0, ry0, rx1, ry1] = rect;
  for (const b of blocks) {
    for (const l of b.lines) {
      if (l.bbox[2] < rx0 - 2 || l.bbox[0] > rx1 + 2 || l.bbox[3] < ry0 - 2 || l.bbox[1] > ry1 + 2) continue;
      let buf = "";
      for (const ch of l.chars) {
        const q = ch.quad;
        const cx = (q[0] + q[2] + q[4] + q[6]) / 4;
        const cy = (q[1] + q[3] + q[5] + q[7]) / 4;
        if (cx >= rx0 - 2 && cx <= rx1 + 2 && cy >= ry0 - 2 && cy <= ry1 + 2) buf += ch.c;
      }
      const clean = buf.replace(/\s+/g, " ").trim();
      if (clean) lines.push(clean);
    }
  }
  return lines.join(" ").trim();
}

// ---------- export of the comment summary ----------

/** The comment kinds' names: the ones of the comments panel, except for the stamp. */
const KIND_LABELS = new Map<string, I18nKey>([
  ["Highlight", "kind.Highlight"],
  ["Underline", "kind.Underline"],
  ["StrikeOut", "kind.StrikeOut"],
  ["Squiggly", "kind.Squiggly"],
  ["Text", "kind.Text"],
  ["FreeText", "kind.FreeText"],
  ["Ink", "kind.Ink"],
  ["Square", "kind.Square"],
  ["Circle", "kind.Circle"],
  ["Line", "kind.Line"],
  ["Stamp", "engine.kindStamp"],
  ["Redact", "kind.Redact"],
]);

export function commentKindLabel(kind: string, lang: UiLang = "pt"): string {
  const key = KIND_LABELS.get(kind);
  return key ? translate(lang, key) : kind;
}

const summaryTitle = (title: string, lang: UiLang): string =>
  translate(lang, "engine.summaryTitle", { title: title || translate(lang, "engine.document") });

const pageHeading = (item: CommentSummaryItem, lang: UiLang): string =>
  translate(lang, "engine.pageHeading", { n: item.pageLabel || item.page + 1 });

/** The kind of a comment and who wrote it. */
const commentMeta = (item: CommentSummaryItem, lang: UiLang): string =>
  [commentKindLabel(item.kind, lang), item.author].filter(Boolean).join(" · ");

export function formatCommentsMarkdown(items: CommentSummaryItem[], title: string, lang: UiLang = "pt"): string {
  const total = translate(lang, "engine.summaryTotal", { n: items.length });
  const generated = translate(lang, "engine.summaryGenerated", { date: formatDate(new Date(), lang) });
  const lines: string[] = [`# ${summaryTitle(title, lang)}`, "", `${total} · ${generated}`, ""];
  let curPage = -1;
  for (const it of items) {
    if (it.page !== curPage) {
      curPage = it.page;
      lines.push(`## ${pageHeading(it, lang)}`, "");
    }
    const meta = commentMeta(it, lang);
    lines.push(`- **${meta}**`);
    if (it.quote) lines.push(`  > ${it.quote.replace(/\r?\n/g, " ")}`);
    if (it.contents) lines.push(`  ${it.contents.replace(/\r?\n/g, "  \n  ")}`);
    lines.push("");
  }
  return lines.join("\r\n");
}

const SUMMARY_COLUMNS = [
  "engine.columnPage",
  "engine.columnKind",
  "engine.columnAuthor",
  "engine.columnQuote",
  "engine.columnComment",
] as const satisfies I18nKey[];

export function formatCommentsCsv(items: CommentSummaryItem[], lang: UiLang = "pt"): string {
  const rows = [SUMMARY_COLUMNS.map((key) => translate(lang, key)).join(";")];
  for (const it of items) {
    rows.push(
      [it.pageLabel || String(it.page + 1), commentKindLabel(it.kind, lang), it.author, it.quote, it.contents]
        .map(csvCell)
        .join(";"),
    );
  }
  return `\ufeff${rows.join("\r\n")}\r\n`;
}

function winAnsiSafeHex(s: string): string {
  const CP1252: Record<number, number> = {
    0x20ac: 0x80,
    0x201a: 0x82,
    0x0192: 0x83,
    0x201e: 0x84,
    0x2026: 0x85,
    0x2020: 0x86,
    0x2021: 0x87,
    0x02c6: 0x88,
    0x2030: 0x89,
    0x0160: 0x8a,
    0x2039: 0x8b,
    0x0152: 0x8c,
    0x017d: 0x8e,
    0x2018: 0x91,
    0x2019: 0x92,
    0x201c: 0x93,
    0x201d: 0x94,
    0x2022: 0x95,
    0x2013: 0x96,
    0x2014: 0x97,
    0x02dc: 0x98,
    0x2122: 0x99,
    0x0161: 0x9a,
    0x203a: 0x9b,
    0x0153: 0x9c,
    0x017e: 0x9e,
    0x0178: 0x9f,
  };
  let hex = "";
  for (const ch of s) {
    const u = ch.codePointAt(0)!;
    const b = (u >= 0x20 && u <= 0x7e) || (u >= 0xa0 && u <= 0xff) ? u : (CP1252[u] ?? (u === 9 ? 0x20 : 0x3f));
    hex += b.toString(16).padStart(2, "0");
  }
  return hex;
}

function wrapChars(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let cur = "";
    for (const word of para.split(/\s+/)) {
      if (!word) continue;
      if (!cur) cur = word;
      else if (cur.length + 1 + word.length <= maxChars) cur += ` ${word}`;
      else {
        out.push(cur);
        cur = word;
      }
    }
    if (cur) out.push(cur);
  }
  return out.length ? out : [""];
}

/** Makes a clean A4 PDF with the organised summary of every comment and markup. */
export function buildCommentsSummaryPdf(items: CommentSummaryItem[], title: string, lang: UiLang = "pt"): Uint8Array {
  const doc = new mupdf.PDFDocument();
  const fReg = doc.newDictionary();
  fReg.put("Type", doc.newName("Font"));
  fReg.put("Subtype", doc.newName("Type1"));
  fReg.put("BaseFont", doc.newName("Helvetica"));
  fReg.put("Encoding", doc.newName("WinAnsiEncoding"));
  const fRegRef = doc.addObject(fReg);
  const fBold = doc.newDictionary();
  fBold.put("Type", doc.newName("Font"));
  fBold.put("Subtype", doc.newName("Type1"));
  fBold.put("BaseFont", doc.newName("Helvetica-Bold"));
  fBold.put("Encoding", doc.newName("WinAnsiEncoding"));
  const fBoldRef = doc.addObject(fBold);

  const W = 595,
    H = 842,
    M = 48;
  const pagesOps: string[] = [];
  let ops = "";
  let y = H - M;

  const newPage = () => {
    if (ops) pagesOps.push(ops);
    ops = "";
    y = H - M;
  };
  const ensure = (need: number) => {
    if (y - need < M) newPage();
  };
  const drawLine = (text: string, size: number, bold: boolean, x: number, gray = 0.12) => {
    ensure(size + 6);
    ops += `BT ${gray.toFixed(2)} g /${bold ? "FB" : "FR"} ${size} Tf 1 0 0 1 ${x} ${y.toFixed(1)} Tm <${winAnsiSafeHex(text)}> Tj ET\n`;
    y -= size * 1.4;
  };

  const total = translate(lang, "engine.summaryTotal", { n: items.length });
  drawLine(summaryTitle(title, lang), 15, true, M, 0.1);
  drawLine(`${total} · ${formatDate(new Date(), lang)}`, 9.5, false, M, 0.4);
  y -= 8;

  if (!items.length) {
    drawLine(translate(lang, "engine.summaryEmpty"), 11, false, M, 0.35);
  } else {
    let curPage = -1;
    for (const it of items) {
      if (it.page !== curPage) {
        curPage = it.page;
        ensure(36);
        y -= 6;
        ops += `0.85 G 0.7 w ${M} ${(y + 10).toFixed(1)} m ${W - M} ${(y + 10).toFixed(1)} l S\n`;
        drawLine(pageHeading(it, lang), 12, true, M, 0.15);
      }
      drawLine(`• ${commentMeta(it, lang)}`, 10, true, M + 4, 0.15);
      if (it.quote) {
        for (const ln of wrapChars(`“${it.quote}”`, 82)) drawLine(ln, 9.5, false, M + 16, 0.32);
      }
      if (it.contents) {
        for (const ln of wrapChars(it.contents, 84)) drawLine(ln, 10, false, M + 16, 0.1);
      }
      y -= 4;
    }
  }
  if (ops) pagesOps.push(ops);

  for (const content of pagesOps) {
    const res = doc.newDictionary();
    const fd = doc.newDictionary();
    fd.put("FR", fRegRef);
    fd.put("FB", fBoldRef);
    res.put("Font", fd);
    doc.insertPage(-1, doc.addPage([0, 0, W, H], 0, res, content));
  }
  doc.setMetaData("info:Title", summaryTitle(title, lang));
  const buf = doc.saveToBuffer("garbage,compress,objstms");
  const out = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  doc.destroy();
  return out;
}
