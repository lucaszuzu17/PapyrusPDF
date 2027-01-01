// Analysis, geometry repair and text recovery for Type 3 fonts without a /ToUnicode map.
// Many PDFs made by PDF/A converters (iText, Ghostscript, etc.) turn fonts into
// Type 3 vectors with numeric glyph names (/1, /2, ...) and an inverted /FontBBox ([0 0 1 -1]).
import type * as mupdf from "mupdf";
import type { Rect } from "./types.ts";

export interface GlyphBox {
  empty: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Type3FontInfo {
  objNum: number;
  ref: mupdf.PDFObject;
  fingerprint: string;
  codeToGlyphName: Map<number, string>;
  glyphBoxes: Map<string, GlyphBox>;
  emptyCodes: Set<number>;
  actualBBox: Rect | null;
  hasToUnicode: boolean;
  needsRecovery: boolean;
}

const R = (o: mupdf.PDFObject) => (o.isIndirect() ? o.resolve() : o);

// Standard glyph names (basic WinAnsi / Adobe Glyph List) that MuPDF already decodes without OCR.
const STD_GLYPH_NAMES = new Set([
  "space",
  "exclam",
  "quotedbl",
  "numbersign",
  "dollar",
  "percent",
  "ampersand",
  "quotesingle",
  "parenleft",
  "parenright",
  "asterisk",
  "plus",
  "comma",
  "hyphen",
  "period",
  "slash",
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "colon",
  "semicolon",
  "less",
  "equal",
  "greater",
  "question",
  "at",
  "bracketleft",
  "backslash",
  "bracketright",
  "asciicircum",
  "underscore",
  "grave",
  "braceleft",
  "bar",
  "braceright",
  "asciitilde",
  "Agrave",
  "Aacute",
  "Acircumflex",
  "Atilde",
  "Adieresis",
  "Aring",
  "AE",
  "Ccedilla",
  "Egrave",
  "Eacute",
  "Ecircumflex",
  "Edieresis",
  "Igrave",
  "Iacute",
  "Icircumflex",
  "Idieresis",
  "Eth",
  "Ntilde",
  "Ograve",
  "Oacute",
  "Ocircumflex",
  "Otilde",
  "Odieresis",
  "Oslash",
  "Ugrave",
  "Uacute",
  "Ucircumflex",
  "Udieresis",
  "Yacute",
  "Thorn",
  "germandbls",
  "agrave",
  "aacute",
  "acircumflex",
  "atilde",
  "adieresis",
  "aring",
  "ae",
  "ccedilla",
  "egrave",
  "eacute",
  "ecircumflex",
  "edieresis",
  "igrave",
  "iacute",
  "icircumflex",
  "idieresis",
  "eth",
  "ntilde",
  "ograve",
  "oacute",
  "ocircumflex",
  "otilde",
  "odieresis",
  "oslash",
  "ugrave",
  "uacute",
  "ucircumflex",
  "udieresis",
  "yacute",
  "thorn",
  "ydieresis",
  "Euro",
  "bullet",
  "endash",
  "emdash",
  "quoteleft",
  "quoteright",
  "quotedblleft",
  "quotedblright",
  "degree",
  "section",
  "copyright",
  "registered",
  "ordfeminine",
  "ordmasculine",
  "mu",
  "multiply",
  "divide",
]);

function isStandardGlyphName(name: string): boolean {
  if (!name || name === ".notdef") return true;
  if (/^[A-Za-z]$/.test(name)) return true;
  if (STD_GLYPH_NAMES.has(name)) return true;
  if (/^uni[0-9A-Fa-f]{4}$/.test(name) || /^u[0-9A-Fa-f]{4,6}$/.test(name)) return true;
  return false;
}

/** Extracts the indirect object number from the name MuPDF gives a Type 3 font ("Type3 (8 0 R)"). */
export function type3FontObjNum(fontName: string): number | null {
  const m = /^Type3\s*\((\d+)\s+\d+\s+R\)$/.exec(fontName);
  return m ? Number(m[1]) : null;
}

type Mat6 = [number, number, number, number, number, number];

const mulMat = (a: Mat6, b: Mat6): Mat6 => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];

/** Analyses a Type 3 font CharProc stream and computes the real rectangle of the drawing in glyph space. */
export function parseCharProcBounds(src: string): GlyphBox {
  const hasDraw = /\b(f|F|f\*|S|s|B|B\*|b|b\*|Do|BI|sh)\b/.test(src);
  if (!hasDraw) return { empty: true, minX: 0, minY: 0, maxX: 0, maxY: 0 };

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let ctm: Mat6 = [1, 0, 0, 1, 0, 0];
  const stack: Mat6[] = [];
  const nums: number[] = [];

  const addPt = (x: number, y: number) => {
    const tx = ctm[0] * x + ctm[2] * y + ctm[4];
    const ty = ctm[1] * x + ctm[3] * y + ctm[5];
    if (tx < minX) minX = tx;
    if (tx > maxX) maxX = tx;
    if (ty < minY) minY = ty;
    if (ty > maxY) maxY = ty;
  };

  // Light tokenising of PDF operators (ignores comments and strings; only needs numbers and graphics operators).
  const clean = src.replace(/%[^\r\n]*/g, " ");
  const tokens = clean.match(/[+-]?(?:\d+\.?\d*|\.\d+)|[A-Za-z*]+/g) ?? [];
  for (const tok of tokens) {
    if (/^[+-]?(?:\d|\.)/.test(tok)) {
      const v = Number(tok);
      if (Number.isFinite(v)) nums.push(v);
      continue;
    }
    switch (tok) {
      case "q":
        stack.push([...ctm]);
        nums.length = 0;
        break;
      case "Q":
        if (stack.length) ctm = stack.pop()!;
        nums.length = 0;
        break;
      case "cm":
        if (nums.length >= 6) {
          const m = nums.slice(-6) as Mat6;
          ctm = mulMat(m, ctm);
        }
        nums.length = 0;
        break;
      case "m":
      case "l":
        if (nums.length >= 2) addPt(nums[nums.length - 2], nums[nums.length - 1]);
        nums.length = 0;
        break;
      case "c":
        if (nums.length >= 6) {
          const n = nums.length;
          addPt(nums[n - 6], nums[n - 5]);
          addPt(nums[n - 4], nums[n - 3]);
          addPt(nums[n - 2], nums[n - 1]);
        }
        nums.length = 0;
        break;
      case "v":
      case "y":
        if (nums.length >= 4) {
          const n = nums.length;
          addPt(nums[n - 4], nums[n - 3]);
          addPt(nums[n - 2], nums[n - 1]);
        }
        nums.length = 0;
        break;
      case "re":
        if (nums.length >= 4) {
          const n = nums.length;
          const x = nums[n - 4],
            y = nums[n - 3],
            w = nums[n - 2],
            h = nums[n - 1];
          addPt(x, y);
          addPt(x + w, y);
          addPt(x, y + h);
          addPt(x + w, y + h);
        }
        nums.length = 0;
        break;
      case "Do":
      case "BI":
        // XObject / inline image draws in the unit square transformed by the current CTM
        addPt(0, 0);
        addPt(1, 0);
        addPt(0, 1);
        addPt(1, 1);
        nums.length = 0;
        break;
      default:
        nums.length = 0;
        break;
    }
  }

  if (minX === Infinity) return { empty: true, minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { empty: false, minX, minY, maxX, maxY };
}

/** Fast FNV-1a hash to identify the Type 3 font even after its objects are renumbered on save. */
function hashString(parts: string[]): string {
  let h = 0x811c9dc5;
  for (const p of parts) {
    for (let i = 0; i < p.length; i++) {
      h ^= p.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= 0x1f;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Inspects a `/Subtype /Type3` font. */
export function inspectType3Font(ref: mupdf.PDFObject): Type3FontInfo | null {
  if (!ref.isIndirect()) return null;
  const f = R(ref);
  if (!f.isDictionary()) return null;
  const sub = R(f.get("Subtype"));
  if (!sub.isName() || sub.asName() !== "Type3") return null;

  const objNum = ref.asIndirect();
  const codeToGlyphName = new Map<number, string>();
  const enc = R(f.get("Encoding"));
  if (enc.isDictionary()) {
    const diff = R(enc.get("Differences"));
    if (diff.isArray()) {
      let code = 0;
      diff.forEach((v) => {
        if (v.isNumber()) code = v.asNumber();
        else if (v.isName()) {
          codeToGlyphName.set(code, v.asName());
          code++;
        }
      });
    }
  }

  const glyphBoxes = new Map<string, GlyphBox>();
  const cp = R(f.get("CharProcs"));
  let fMinX = Infinity,
    fMinY = Infinity,
    fMaxX = -Infinity,
    fMaxY = -Infinity;
  const sigParts: string[] = [];

  if (cp.isDictionary()) {
    const entries: [string, mupdf.PDFObject][] = [];
    cp.forEach((v, k) => {
      entries.push([String(k), v]);
    });
    entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    for (const [k, v] of entries) {
      if (!v.isStream()) continue;
      let src = "";
      try {
        const buf = v.readStream();
        src = buf.asString();
        buf.destroy();
      } catch {
        continue;
      }
      const gb = parseCharProcBounds(src);
      glyphBoxes.set(k, gb);
      sigParts.push(`${k}:${src.length}:${src.slice(0, 64)}`);
      if (!gb.empty) {
        if (gb.minX < fMinX) fMinX = gb.minX;
        if (gb.maxX > fMaxX) fMaxX = gb.maxX;
        if (gb.minY < fMinY) fMinY = gb.minY;
        if (gb.maxY > fMaxY) fMaxY = gb.maxY;
      }
    }
  }

  const emptyCodes = new Set<number>();
  let totalNonEmpty = 0,
    stdNonEmpty = 0;
  for (const [code, gname] of codeToGlyphName) {
    const gb = glyphBoxes.get(gname);
    if (!gb || gb.empty || gname === ".notdef" || gname === "space") {
      emptyCodes.add(code);
    } else {
      totalNonEmpty++;
      if (isStandardGlyphName(gname)) stdNonEmpty++;
    }
  }

  const tu = f.get("ToUnicode");
  const hasToUnicode = !tu.isNull() && tu.isStream();
  const actualBBox: Rect | null = fMinX < Infinity ? [fMinX, fMinY, fMaxX, fMaxY] : null;
  const needsRecovery = !hasToUnicode && totalNonEmpty > 0 && stdNonEmpty / totalNonEmpty < 0.5;

  return {
    objNum,
    ref,
    fingerprint: hashString(sigParts),
    codeToGlyphName,
    glyphBoxes,
    emptyCodes,
    actualBBox,
    hasToUnicode,
    needsRecovery,
  };
}

/** Walks the resources of a page (and its Form XObjects) and returns every Type 3 font found. */
export function pageType3Fonts(
  pageObj: mupdf.PDFObject,
  sharedSeenFonts?: Set<number>,
  sharedSeenForms?: Set<number>,
): Type3FontInfo[] {
  const seenFonts = sharedSeenFonts ?? new Set<number>();
  const seenForms = sharedSeenForms ?? new Set<number>();
  const out: Type3FontInfo[] = [];
  const walk = (res: mupdf.PDFObject, depth: number) => {
    if (!res.isDictionary() || depth > 5) return;
    const fonts = R(res.get("Font"));
    if (fonts.isDictionary()) {
      fonts.forEach((v) => {
        if (!v.isIndirect() || seenFonts.has(v.asIndirect())) return;
        seenFonts.add(v.asIndirect());
        const info = inspectType3Font(v);
        if (info) out.push(info);
      });
    }
    const xo = R(res.get("XObject"));
    if (xo.isDictionary()) {
      xo.forEach((v) => {
        if (!v.isIndirect() || seenForms.has(v.asIndirect())) return;
        seenForms.add(v.asIndirect());
        const r = R(v);
        if (r.get("Subtype").isName() && r.get("Subtype").asName() === "Form") {
          walk(R(r.get("Resources")), depth + 1);
        }
      });
    }
  };
  walk(R(pageObj.getInheritable("Resources")), 0);
  return out;
}

/**
 * Repairs an inverted or degenerate `/FontBBox` (such as `[0 0 1 -1]`) in the document's Type 3 fonts.
 * Must be called in `adopt()` BEFORE `doc.enableJournal()`, so as not to mark the document as
 * changed and to keep the Undo history intact. Does not change how the glyphs are rendered.
 */
export function repairType3FontBBoxes(doc: mupdf.PDFDocument): Map<number, Type3FontInfo> {
  const all = new Map<number, Type3FontInfo>();
  const seenFonts = new Set<number>();
  const seenForms = new Set<number>();
  const n = doc.countPages();
  for (let i = 0; i < n; i++) {
    let pageObj: mupdf.PDFObject;
    try {
      pageObj = doc.findPage(i);
    } catch {
      continue;
    }
    for (const info of pageType3Fonts(pageObj, seenFonts, seenForms)) {
      if (all.has(info.objNum)) continue;
      all.set(info.objNum, info);
      if (!info.actualBBox) continue;
      const f = R(info.ref);
      const fb = R(f.get("FontBBox"));
      let broken = true;
      if (fb.isArray() && fb.length >= 4) {
        const bx0 = fb.get(0).asNumber(),
          by0 = fb.get(1).asNumber();
        const bx1 = fb.get(2).asNumber(),
          by1 = fb.get(3).asNumber();
        const [, ay0, ax1, ay1] = info.actualBBox;
        broken =
          by1 < by0 ||
          bx1 < bx0 ||
          (bx0 === 0 && by0 === 0 && bx1 === 0 && by1 === 0) ||
          (by1 <= 0 && ay1 > 0.05) ||
          (bx1 <= 0 && ax1 > 0.05) ||
          Math.abs(by1 - by0) < 0.001 ||
          (ay0 < by0 - 0.5 && ay1 > by1 + 0.5);
      }
      if (broken) {
        const arr = doc.newArray();
        for (const v of info.actualBBox) arr.push(Math.round(v * 10000) / 10000);
        f.put("FontBBox", arr);
      }
    }
  }
  return all;
}
