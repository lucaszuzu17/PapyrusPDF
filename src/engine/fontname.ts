// PDF font names → readable family. No dependencies: used by the engine and by the interface.

/** Takes off the subset prefix ("ABCDEF+Calibri" → "Calibri"). */
export const stripSubset = (name: string) => name.replace(/^[A-Z]{6}\+/, "");

/** Is the PDF font a subset (with only the letters the document used)? */
export const isSubset = (name: string) => /^[A-Z]{6}\+/.test(name);

// The standard PDF fonts appear in MuPDF under the names of their free equivalents (Nimbus).
const ALIASES: [RegExp, string][] = [
  [/^(nimbussans|helvetica|arial|liberationsans)$/i, "Arial"],
  [/^(nimbusroman|times|liberationserif)$/i, "Times New Roman"],
  [/^(nimbusmono|courier|liberationmono)$/i, "Courier New"],
];

const STYLE =
  /(bold|black|heavy|semibold|demibold|demi|extrabold|ultrabold|light|extralight|ultralight|semilight|medium|thin|italic|oblique|regular|book|roman|condensed|narrow)/gi;

const SYMBOLIC =
  /^(symbol|wingdings\d*|webdings|zapfdingbats|dingbats|marlett|mtextra|opensymbol|applesymbols|fontawesome|materialicons|icomoon|glyphicons)$/i;

export interface FontStyle {
  family: string;
  bold: boolean;
  italic: boolean;
}

/** Is it a symbol/icon font (no use for common Latin text)? */
export function isSymbolicFont(pdfName: string): boolean {
  const clean = stripSubset(pdfName)
    .replace(/(PSMT|PS|MT)(?=$|[-,])/g, "")
    .split(/[-,]/)[0]
    .replace(/[^a-z0-9]/gi, "");
  return SYMBOLIC.test(clean);
}

/** Generic typographic category of the font ("sans", "serif" or "mono"). */
export function genericFontCategory(pdfName: string): "sans" | "serif" | "mono" {
  const { family } = fontStyle(pdfName);
  if (/courier|mono|consol|menlo|fira\s*code|jetbrains/i.test(family)) return "mono";
  if (
    /times|roman|serif|georgia|garamond|cambria|book|palatino|baskerville|didot/i.test(family) &&
    !/sans/i.test(family)
  )
    return "serif";
  return "sans";
}

/**
 * Family and style from the PDF's PostScript name:
 * "BCDGEE+TimesNewRomanPS-BoldItalicMT" → Times New Roman, bold, italic.
 */
export function fontStyle(pdfName: string): FontStyle {
  const name = stripSubset(pdfName);
  const [rawFamily, ...rest] = name.split(/[-,]/);
  const styleText = rest.join(" ");
  const bold = /bold|black|heavy|semibold|demi/i.test(name);
  const italic = /italic|oblique|-it$|,it$/i.test(name);
  let family = rawFamily.replace(/(PSMT|PS|MT)$/, "");
  for (const [re, real] of ALIASES) if (re.test(family)) return { family: real, bold, italic };
  // "TimesNewRoman" → "Times New Roman"; "SegoeUI" → "Segoe UI"
  family = family
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .trim();
  // a style stuck to the family with no hyphen ("CalibriBold") becomes a style
  if (!styleText) family = family.replace(new RegExp(`\\s*${STYLE.source}$`, "i"), "").trim() || family;
  return { family: family || "Arial", bold, italic };
}

/** CSS font stack to show the text much like the PDF's. */
export function cssFontFamily(pdfName: string): string {
  const { family } = fontStyle(pdfName);
  const cat = genericFontCategory(pdfName);
  const generic = cat === "serif" ? "serif" : cat === "mono" ? "monospace" : "sans-serif";
  return `"${family.replace(/"/g, "")}", ${generic}`;
}

/** Key to compare font names ("Times New Roman Bold" and "TimesNewRomanPS-BoldMT" → "timesnewromanbold"). */
export function fontKey(name: string): string {
  return stripSubset(name)
    .replace(/(PSMT|PS|MT)(?=$|[-,])/g, "")
    .replace(/PS(?=-)/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/(mt|psmt)$/, "");
}

// Private-use symbols (PUA) written by Word/Symbol/Wingdings in PDFs → standard Unicode.
const PUA_MAP: Record<string, string> = {
  "\uF0B7": "•",
  "\uF09F": "•",
  "\uF06C": "•",
  "\uF0A7": "▪",
  "\uF06E": "■",
  "\uF06F": "□",
  "\uF076": "❖",
  "\uF0D8": "➢",
  "\uF0FC": "✓",
  "\uF0FB": "✗",
  "\uF0A8": "☐",
  "\uF0FE": "☑",
  "\uF0B0": "°",
  "\uF0B1": "±",
  "\uF0A3": "≤",
  "\uF0B3": "≥",
  "\uF0B9": "≠",
  "\uF0AE": "→",
  "\uF0AC": "←",
  "\uF0E0": "⇒",
  "\uF020": " ",
  "\uF02D": "-",
};

// Latin presentation ligatures extracted from PDFs (LaTeX/Word) → normal editable letters.
const LIGATURES: Record<string, string> = {
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st",
};

/**
 * Normalises text that was extracted or typed before editing/writing it to the PDF:
 * - joins decomposed accents (NFD → NFC) so that they do not become "a?";
 * - converts PUA bullets (Symbol/Wingdings from Word) and ligatures to standard Unicode;
 * - replaces exotic spaces with a common space and removes invisible characters that have no glyph.
 */
export function normalizePdfText(text: string): string {
  let out = text.replace(/\r\n?/g, "\n").normalize("NFC");
  out = out.replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, "");
  out = out.replace(/[\u00A0\u2000-\u200A\u202F\u205F]/g, " ");
  out = out.replace(/[\uF020-\uF0FF\uFB00-\uFB06]/g, (ch) => PUA_MAP[ch] ?? LIGATURES[ch] ?? ch);
  return out;
}
