import * as mupdf from "mupdf";
import { n3 } from "../content.ts";
import type { EngineContext } from "../context.ts";
import { base14Font, FONT_KEY, winAnsiByte } from "../encoding.ts";
import type { FontProvider } from "../engine-types.ts";
import { fontStyle, genericFontCategory, stripSubset } from "../fontname.ts";
import { type GlyphSource, normalizePdfText } from "../fonts.ts";

/** Adds generic Unicode system fonts only for the characters no earlier font covered. */
export function appendUnicodeFallbacks(
  ctx: EngineContext,
  sources: GlyphSource[],
  text: string,
  refFont: string,
): void {
  if (!ctx.fontProvider) return;
  let remaining = [...new Set(text)].filter((ch) => ch.trim() && !sources.some((s) => s.glyph(ch)));
  if (!remaining.length) return;
  const cat = genericFontCategory(refFont);
  const { bold, italic } = fontStyle(refFont);
  const suf = bold && italic ? " Bold Italic" : bold ? " Bold" : italic ? " Italic" : "";
  const candidates =
    cat === "serif"
      ? [`Cambria${suf}`, `Times New Roman${suf}`, "Segoe UI Symbol", "Cambria Math", "Segoe UI", "Arial"]
      : cat === "mono"
        ? [`Consolas${suf}`, `Courier New${suf}`, "Segoe UI Symbol", "Cambria Math", "Segoe UI", "Arial"]
        : [`Segoe UI${suf}`, `Arial${suf}`, "Segoe UI Symbol", "Cambria Math", "Times New Roman"];
  for (const cand of candidates) {
    if (!remaining.length) break;
    const sys = systemSource(ctx, cand);
    if (!sys || sources.some((s) => s.key === sys.key)) continue;
    if (!remaining.some((ch) => sys.glyph(ch))) continue;
    sources.push(sys);
    remaining = remaining.filter((ch) => !sys.glyph(ch));
  }
}

/**
 * Encodes a line of text with the given Base-14 font, turning to Unicode system fonts only
 * if there are characters outside WinAnsi (avoids "?" in headers, footers, watermarks and OCR).
 */
export function encodeLineOps(
  ctx: EngineContext,
  text: string,
  base: string,
  size: number,
  fonts: Record<string, mupdf.PDFObject>,
): { ops: string; width: number } {
  const clean = normalizePdfText(text).replace(/\n/g, " ");
  const b14 = base14Source(ctx, base);
  const sources: GlyphSource[] = [b14];
  appendUnicodeFallbacks(ctx, sources, clean, base);
  const pick = (ch: string) => {
    for (const s of sources) {
      const g = s.glyph(ch);
      if (g) return { s, g };
    }
    return { s: b14, g: b14.glyph("?")! };
  };
  let ops = "",
    cur: GlyphSource | null = null,
    hex = "",
    wUnits = 0;
  const flush = () => {
    if (cur && hex) ops += `/${cur.key} ${n3(size)} Tf <${hex}> Tj `;
    hex = "";
  };
  for (const ch of clean) {
    const { s, g } = pick(ch);
    if (s !== cur) {
      flush();
      cur = s;
    }
    hex += g.code.toString(16).padStart(s.twoByte ? 4 : 2, "0");
    wUnits += g.w;
    fonts[s.key] = s.ref;
  }
  flush();
  return { ops: ops.trimEnd(), width: (wUnits / 1000) * size };
}

/** Characters the page draws with each font (by font name). */
export function charsByFont(page: mupdf.PDFPage): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const st = page.toStructuredText("preserve-whitespace");
  st.walk({
    onChar(c, _o, font) {
      const n = font.getName();
      let set = out.get(n);
      if (!set) {
        set = new Set();
        out.set(n, set);
      }
      set.add(c);
    },
  });
  st.destroy();
  return out;
}

/** One of the 14 standard PDF fonts (WinAnsi; does not need to be embedded). */
export function base14Source(ctx: EngineContext, base: string): GlyphSource {
  const font = base14Font(base);
  return {
    kind: "base14",
    key: fontKey(base),
    ref: base14Ref(ctx, base),
    twoByte: false,
    label: base,
    glyph: (ch) => {
      const b = winAnsiByte(ch);
      return b === null ? null : { code: b, w: font.advanceGlyph(font.encodeCharacter(ch.codePointAt(0)!), 0) * 1000 };
    },
  };
}

/** The Windows font equivalent to the PDF's, embedded in the document (once per font). */
export function systemSource(ctx: EngineContext, fontName: string): GlyphSource | null {
  if (!ctx.fontProvider) return null;
  let found: ReturnType<FontProvider>;
  try {
    found = ctx.fontProvider(fontName);
  } catch {
    found = null;
  }
  if (!found) return null;
  const id = `${found.file ?? stripSubset(fontName)}#${found.subfont ?? 0}`;
  let e = ctx.sysFonts.get(id);
  if (!e) {
    let font: mupdf.Font;
    try {
      font = new mupdf.Font(stripSubset(fontName), found.data, found.subfont ?? 0);
    } catch {
      return null;
    }
    // through a temporary document: doc.addFont keeps a cache that survives undo
    const tmp = new mupdf.PDFDocument();
    let ref: mupdf.PDFObject;
    try {
      ref = ctx.d().graftObject(tmp.addFont(font));
    } finally {
      tmp.destroy();
    }
    e = { font, ref, label: fontStyle(fontName).family };
    ctx.sysFonts.set(id, e);
  }
  const { font, ref, label } = e;
  return {
    kind: "system",
    key: `PapyrusS${ref.asIndirect()}`,
    ref,
    twoByte: true,
    label,
    glyph: (ch) => {
      const gid = font.encodeCharacter(ch.codePointAt(0)!);
      return gid > 0 ? { code: gid, w: font.advanceGlyph(gid, 0) * 1000 } : null;
    },
  };
}

function fontKey(base: string): string {
  return FONT_KEY + base.replace(/[^A-Za-z]/g, "");
}

/** Object of a standard font (Base-14) in this document, created the first time. */
function base14Ref(ctx: EngineContext, base: string): mupdf.PDFObject {
  let ref = ctx.fontRefs.get(base);
  if (!ref) {
    // Built by hand: doc.addSimpleFont keeps the font in a MuPDF cache that survives
    // undo and would return the reference of an object already deleted.
    const doc = ctx.d();
    const f = doc.newDictionary();
    f.put("Type", doc.newName("Font"));
    f.put("Subtype", doc.newName("Type1"));
    f.put("BaseFont", doc.newName(base));
    f.put("Encoding", doc.newName("WinAnsiEncoding"));
    ref = doc.addObject(f);
    ctx.fontRefs.set(base, ref);
  }
  return ref;
}
