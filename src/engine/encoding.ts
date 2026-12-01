import * as mupdf from "mupdf";

export const FONT_KEY = "PapyrusF";

export function base14For(fontName: string): string {
  // "Nimbus" names are the Base-14 fonts embedded in MuPDF (NimbusRoman = Times etc.).
  const n = fontName
    .toLowerCase()
    .replace(/nimbusroman/, "times")
    .replace(/nimbussans/, "helvetica");
  const bold = /bold|black|heavy|semibold|demi/.test(n);
  const italic = /italic|oblique/.test(n);
  if (/courier|mono|consol/.test(n))
    return `Courier${bold ? (italic ? "-BoldOblique" : "-Bold") : italic ? "-Oblique" : ""}`;
  if (/times|serif|roman|georgia|garamond|cambria|book/.test(n) && !/sans/.test(n)) {
    return bold ? (italic ? "Times-BoldItalic" : "Times-Bold") : italic ? "Times-Italic" : "Times-Roman";
  }
  return `Helvetica${bold ? (italic ? "-BoldOblique" : "-Bold") : italic ? "-Oblique" : ""}`;
}

export function textWidth(s: string, font: mupdf.Font, size: number): number {
  let w = 0;
  for (const ch of s) w += font.advanceGlyph(font.encodeCharacter(ch.codePointAt(0)!), 0);
  return w * size;
}

export function wrapMeasured(text: string, measure: (s: string) => number, maxWidth?: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    if (!maxWidth) {
      out.push(para);
      continue;
    }
    let cur = "";
    for (const word of para.split(/(\s+)/)) {
      const next = cur + word;
      if (cur && measure(next.trimEnd()) > maxWidth) {
        out.push(cur.trimEnd());
        cur = word.trimStart();
      } else cur = next;
    }
    out.push(cur);
  }
  return out;
}

const base14Fonts = new Map<string, mupdf.Font>();

export function base14Font(base: string): mupdf.Font {
  let f = base14Fonts.get(base);
  if (!f) {
    f = new mupdf.Font(base);
    base14Fonts.set(base, f);
  }
  return f;
}

// Unicode → Windows-1252 (WinAnsiEncoding), in hexadecimal for the Tj operator.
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

/** Windows-1252 byte of the character, or null if it does not exist in that encoding. */
export function winAnsiByte(ch: string): number | null {
  const u = ch.codePointAt(0)!;
  if ((u >= 0x20 && u <= 0x7e) || (u >= 0xa0 && u <= 0xff)) return u;
  if (CP1252[u] !== undefined) return CP1252[u];
  if (u === 0x09) return 0x20;
  return null;
}

export function winAnsiHex(s: string): string {
  let hex = "";
  for (const ch of s) {
    const u = ch.codePointAt(0)!;
    let b: number;
    if ((u >= 0x20 && u <= 0x7e) || (u >= 0xa0 && u <= 0xff)) b = u;
    else if (CP1252[u] !== undefined) b = CP1252[u];
    else if (u === 0x09) b = 0x20;
    else b = 0x3f; // '?'
    hex += b.toString(16).padStart(2, "0");
  }
  return hex;
}

export function pdfUnicodeString(doc: mupdf.PDFDocument, s: string): mupdf.PDFObject {
  if (/^[\x20-\x7e]*$/.test(s)) return doc.newString(s);
  const bytes = new Uint8Array(2 + s.length * 2);
  bytes[0] = 0xfe;
  bytes[1] = 0xff;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    bytes[2 + i * 2] = (code >> 8) & 0xff;
    bytes[3 + i * 2] = code & 0xff;
  }
  return doc.newByteString(bytes);
}
