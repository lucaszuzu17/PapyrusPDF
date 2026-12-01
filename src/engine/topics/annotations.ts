import * as mupdf from "mupdf";
import {
  buildCommentsSummaryPdf,
  extractTextInRect,
  formatCommentsCsv,
  formatCommentsMarkdown,
} from "../comment-summary.ts";
import { appendContent, liveImage, n3 } from "../content.ts";
import type { EngineContext } from "../context.ts";
import { findPatternMatches } from "../redact-patterns.ts";
import type {
  AnnotInfo,
  CommentSummaryItem,
  DocInfo,
  NewAnnot,
  Rect,
  SmartRedactRequest,
  SmartRedactResult,
} from "../types.ts";
import { encodeLineOps } from "./editing-fonts.ts";

// ---------- annotations ----------
export function annotations(ctx: EngineContext, index: number): AnnotInfo[] {
  const page = ctx.d().loadPage(index);
  const out = page.getAnnotations().map((a) => ({
    id: a.getObject().asIndirect(),
    kind: a.getType(),
    rect: (a.hasRect() ? a.getRect() : a.getBounds()) as Rect,
    contents: a.getContents(),
    author: a.hasAuthor() ? a.getAuthor() : "",
    color: [...a.getColor()],
  }));
  page.destroy();
  return out;
}

/** Annotations of every page (comments panel), without links or fields. */
export function allAnnotations(ctx: EngineContext): (AnnotInfo & { page: number })[] {
  const out: (AnnotInfo & { page: number })[] = [];
  const n = ctx.d().countPages();
  for (let i = 0; i < n; i++) {
    for (const a of ctx.engine.annotations(i))
      if (a.kind !== "Link" && a.kind !== "Widget") out.push({ ...a, page: i });
  }
  return out;
}

/** Applies every redaction mark of the document (including the LGPD overlay codes). */
export function applyAllRedactions(ctx: EngineContext): { pages: number; info: DocInfo } {
  const pages = [
    ...new Set(
      ctx.engine
        .allAnnotations()
        .filter((a) => a.kind === "Redact")
        .map((a) => a.page),
    ),
  ];
  if (pages.length) {
    ctx.op("Apply redactions", () => {
      for (const i of pages) applyPageRedactionsInner(ctx, i);
    });
  }
  return { pages: pages.length, info: ctx.engine.info() };
}

function applyPageRedactionsInner(ctx: EngineContext, index: number): void {
  const page = ctx.d().loadPage(index);
  const overlays: { rect: Rect; text: string }[] = [];
  for (const a of page.getAnnotations()) {
    if (a.getType() !== "Redact") continue;
    const txt = (a.getContents() ?? "").trim();
    if (txt) overlays.push({ rect: (a.hasRect() ? a.getRect() : a.getBounds()) as Rect, text: txt });
  }
  page.applyRedactions(
    true,
    mupdf.PDFPage.REDACT_IMAGE_PIXELS,
    mupdf.PDFPage.REDACT_LINE_ART_REMOVE_IF_COVERED,
    mupdf.PDFPage.REDACT_TEXT_REMOVE,
  );
  page.destroy();

  if (overlays.length) {
    const fonts: Record<string, mupdf.PDFObject> = {};
    let ops = "BT\n1 1 1 rg\n";
    for (const ov of overlays) {
      const w = Math.max(1, ov.rect[2] - ov.rect[0]);
      const h = Math.max(1, ov.rect[3] - ov.rect[1]);
      let sz = Math.max(5, Math.min(9.5, h * 0.65));
      let enc = encodeLineOps(ctx, ov.text, "Helvetica-Bold", sz, fonts);
      if (enc.width > w - 3 && enc.width > 0) {
        sz = Math.max(4, sz * ((w - 3) / enc.width));
        enc = encodeLineOps(ctx, ov.text, "Helvetica-Bold", sz, fonts);
      }
      const x = ov.rect[0] + Math.max(1, (w - enc.width) / 2);
      const y = ov.rect[1] + h / 2 + sz * 0.34;
      ops += `1 0 0 -1 ${n3(x)} ${n3(y)} Tm ${enc.ops}\n`;
    }
    ops += "ET";
    appendContent(ctx, index, ops, fonts);
  }
}

/** Finds and marks sensitive data for redaction (CPF, CNPJ, e-mail, phone, CEP, RG, card or a custom term/regex). */
export function redactByPatterns(ctx: EngineContext, req: SmartRedactRequest): SmartRedactResult {
  const total = ctx.d().countPages();
  const targetPages = req.pages?.length ? req.pages : Array.from({ length: total }, (_, i) => i);
  const byPage: { page: number; matches: { rect: Rect; label: string }[] }[] = [];
  const byLabel: Record<string, number> = {};
  let marked = 0;

  for (const pi of targetPages) {
    if (pi < 0 || pi >= total) continue;
    const found = findPatternMatches(ctx.engine.pageText(pi), req, ctx.lang);
    if (!found.length) continue;
    byPage.push({ page: pi, matches: found });
    for (const m of found) {
      marked++;
      byLabel[m.label] = (byLabel[m.label] ?? 0) + 1;
    }
  }

  if (marked > 0) {
    const tpl = req.overlayText?.trim() ?? "";
    ctx.op("Mark smart redaction", () => {
      for (const entry of byPage) {
        const page = ctx.d().loadPage(entry.page);
        for (const m of entry.matches) {
          const a = page.createAnnotation("Redact");
          a.setRect(m.rect);
          if (tpl) a.setContents(tpl.replaceAll(/\{(?:type|tipo)\}/g, m.label));
          a.update();
        }
        page.destroy();
      }
    });
  }
  return { marked, pages: byPage.length, byLabel, info: ctx.engine.info() };
}

export function addAnnotation(ctx: EngineContext, index: number, spec: NewAnnot, author = ""): DocInfo {
  ctx.op(`Annotate (${spec.kind})`, () => {
    const page = ctx.d().loadPage(index);
    const a = page.createAnnotation(spec.kind);
    if (author && a.hasAuthor()) a.setAuthor(author);
    switch (spec.kind) {
      case "Highlight":
      case "Underline":
      case "StrikeOut":
      case "Squiggly":
        a.setQuadPoints(spec.quads);
        a.setColor(spec.color ?? (spec.kind === "Highlight" ? [1, 0.9, 0] : [0.85, 0, 0]));
        break;
      case "Text":
        a.setRect([spec.at[0], spec.at[1], spec.at[0] + 20, spec.at[1] + 20]);
        a.setContents(spec.contents);
        a.setColor(spec.color ?? [1, 0.85, 0.2]);
        break;
      case "FreeText":
        a.setRect(spec.rect);
        a.setContents(spec.contents);
        a.setDefaultAppearance("Helv", spec.size ?? 12, spec.color ?? [0, 0, 0]);
        break;
      case "Ink":
        a.setInkList(spec.strokes);
        a.setColor(spec.color ?? [0, 0.3, 0.8]);
        a.setBorderWidth(spec.width ?? 2);
        break;
      case "Square":
      case "Circle":
        a.setRect(spec.rect);
        a.setColor(spec.color ?? [0.85, 0, 0]);
        a.setBorderWidth(spec.width ?? 2);
        break;
      case "Line":
        a.setLine(spec.from, spec.to);
        a.setColor(spec.color ?? [0.85, 0, 0]);
        a.setBorderWidth(spec.width ?? 2);
        if (spec.arrow) a.setLineEndingStyles("None", "ClosedArrow");
        break;
      case "Stamp": {
        a.setRect(spec.rect);
        const doc = ctx.d();
        const img = new mupdf.Image(spec.png);
        const res = doc.newDictionary();
        const xo = doc.newDictionary();
        xo.put("I", liveImage(doc, img));
        res.put("XObject", xo);
        img.destroy();
        // The appearance is drawn in the page space without rotation: it turns together with the
        // page, so that the stamp stands upright on the screen and on paper.
        const rotObj = page.getObject().getInheritable("Rotate");
        const rot = rotObj.isNull() ? 0 : ((rotObj.asNumber() % 360) + 360) % 360;
        const c = Math.round(Math.cos((rot * Math.PI) / 180)),
          s = Math.round(Math.sin((rot * Math.PI) / 180));
        const w = spec.rect[2] - spec.rect[0],
          h = spec.rect[3] - spec.rect[1];
        a.setAppearance(null, null, [c, s, -s, c, 0, 0], [0, 0, w, h], res, `q ${n3(w)} 0 0 ${n3(h)} 0 0 cm /I Do Q`);
        break;
      }
      case "Redact":
        a.setRect(spec.rect);
        if (spec.overlayText?.trim()) a.setContents(spec.overlayText.trim());
        break;
    }
    a.update();
    page.destroy();
  });
  return ctx.engine.info();
}

export function deleteAnnotation(ctx: EngineContext, index: number, id: number): DocInfo {
  ctx.op("Delete annotation", () => {
    const page = ctx.d().loadPage(index);
    const a = page.getAnnotations().find((x) => x.getObject().asIndirect() === id);
    if (a) page.deleteAnnotation(a);
    page.destroy();
  });
  return ctx.engine.info();
}

export function setAnnotationContents(ctx: EngineContext, index: number, id: number, text: string): DocInfo {
  ctx.op("Edit comment", () => {
    const page = ctx.d().loadPage(index);
    const a = page.getAnnotations().find((x) => x.getObject().asIndirect() === id);
    if (a) {
      a.setContents(text);
      a.update();
    }
    page.destroy();
  });
  return ctx.engine.info();
}

/** Really applies the page's pending redactions (removes the content they cover). */
export function applyRedactions(ctx: EngineContext, index: number): DocInfo {
  ctx.op("Apply redaction", () => {
    applyPageRedactionsInner(ctx, index);
  });
  return ctx.engine.info();
}

// ---------- comment summary ----------

/** Lists every annotation with the text marked under highlights/underlines/redactions. */
export function commentsSummary(ctx: EngineContext): CommentSummaryItem[] {
  const doc = ctx.d();
  const n = doc.countPages();
  const out: CommentSummaryItem[] = [];
  const markupKinds = new Set(["Highlight", "Underline", "StrikeOut", "Squiggly", "Redact"]);
  for (let i = 0; i < n; i++) {
    const anns = ctx.engine.annotations(i).filter((a) => a.kind !== "Link" && a.kind !== "Widget");
    if (!anns.length) continue;
    const p = doc.loadPage(i);
    const pageLabel = p.getLabel() || String(i + 1);
    p.destroy();
    const blocks = anns.some((a) => markupKinds.has(a.kind)) ? ctx.engine.pageText(i) : null;
    for (const a of anns) {
      const quote = blocks && markupKinds.has(a.kind) ? extractTextInRect(blocks, a.rect) : "";
      out.push({
        page: i,
        pageLabel,
        kind: a.kind,
        author: a.author,
        contents: a.contents,
        quote,
        color: a.color,
      });
    }
  }
  return out;
}

/** Exports the comment summary as Markdown, CSV or an A4 PDF. */
export function exportCommentsSummary(ctx: EngineContext, format: "md" | "csv" | "pdf"): Uint8Array {
  const items = ctx.engine.commentsSummary();
  const title = ctx.d().getMetaData("info:Title") || ctx.title;
  if (format === "pdf") return buildCommentsSummaryPdf(items, title, ctx.lang);
  const text = format === "csv" ? formatCommentsCsv(items, ctx.lang) : formatCommentsMarkdown(items, title, ctx.lang);
  return new TextEncoder().encode(text);
}
