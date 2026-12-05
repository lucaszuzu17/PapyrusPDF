import { fontStyle, isSymbolicFont, normalizePdfText } from "../../../engine/fontname.ts";
import { formatDecimal, type UiLang } from "../../../shared/i18n.ts";
import type { TextBlock } from "../api.ts";
import type { RGB } from "../state.tsx";

/** Font name with the style chosen in the floating bar (keeps the original one if nothing changed). */
export function styledFontName(
  baseFont: string,
  bold: boolean,
  italic: boolean,
  origBold: boolean,
  origItalic: boolean,
): string {
  if (bold === origBold && italic === origItalic) return baseFont;
  const fam = fontStyle(baseFont).family;
  if (bold && italic) return `${fam}-BoldItalic`;
  if (bold) return `${fam}-Bold`;
  if (italic) return `${fam}-Italic`;
  return fam;
}

export function formatMeasure(mm: number, scale: number, lang: UiLang): string {
  const s =
    mm >= 1000
      ? `${formatDecimal(mm / 1000, 2, lang)} m`
      : mm >= 10
        ? `${formatDecimal(mm / 10, 2, lang)} cm (${formatDecimal(mm, 1, lang)} mm)`
        : `${formatDecimal(mm, 1, lang)} mm`;
  return scale > 1 ? `${s} · 1:${scale}` : s;
}

/** Predominant style of the block (avoids taking the symbol or highlight font of a single line). */
export function blockStyle(b: TextBlock): { font: string; size: number; color: RGB } {
  const counts = new Map<string, { font: string; size: number; color: RGB; weight: number; sym: boolean }>();
  for (const l of b.lines) {
    const w = Math.max(1, l.text.trim().length);
    const sym = isSymbolicFont(l.font);
    const k = `${l.font}|${Math.round(l.size * 10)}|${l.color.map((v) => Math.round(v * 100)).join(",")}`;
    const prev = counts.get(k);
    if (prev) prev.weight += w;
    else counts.set(k, { font: l.font, size: l.size, color: l.color, weight: w, sym });
  }
  const all = [...counts.values()];
  const nonSym = all.filter((x) => !x.sym);
  const pool = nonSym.length ? nonSym : all;
  pool.sort((a, b) => b.weight - a.weight);
  const best = pool[0] ?? b.lines[0];
  return { font: best.font, size: best.size, color: best.color };
}

/** Text of the block: short lines become a line break; full lines continue the paragraph. */
export function blockText(b: TextBlock): string {
  const right = b.bbox[2];
  return normalizePdfText(
    b.lines
      .map((l, i) => {
        const t = l.text.replace(/\s+$/, "");
        if (i === b.lines.length - 1) return t;
        const short = right - l.bbox[2] > l.size * 3;
        return t + (short ? "\n" : " ");
      })
      .join(""),
  );
}

let measureCtx: CanvasRenderingContext2D | null = null;
export function measureCssText(text: string, fontFamily: string, size: number, bold: boolean, italic: boolean): number {
  if (!text) return 0;
  if (!measureCtx && typeof document !== "undefined") {
    measureCtx = document.createElement("canvas").getContext("2d");
  }
  if (!measureCtx) return text.length * size * 0.55;
  measureCtx.font = `${italic ? "italic " : ""}${bold ? "700 " : "400 "}${size}px ${fontFamily}`;
  return measureCtx.measureText(text).width;
}

export function countWrappedLines(
  text: string,
  maxWidth: number,
  fontFamily: string,
  size: number,
  bold: boolean,
  italic: boolean,
): number {
  const lim = Math.max(20, maxWidth);
  let total = 0;
  for (const para of text.split("\n")) {
    if (!para) {
      total++;
      continue;
    }
    let cur = "";
    let lines = 1;
    for (const word of para.split(/(\s+)/)) {
      const next = cur + word;
      if (cur && measureCssText(next.trimEnd(), fontFamily, size, bold, italic) > lim) {
        lines++;
        cur = word.trimStart();
      } else {
        cur = next;
      }
    }
    total += lines;
  }
  return Math.max(1, total);
}
