import * as mupdf from "mupdf";
import type { EngineContext } from "../context.ts";
import type { Recognizer } from "../engine-types.ts";
import { isSymbolicFont } from "../fontname.ts";
import { mergeQuads, quadsBounds, splitTextBlocks, toRGB } from "../geometry.ts";
import { assertPageRenderBudget, MAX_PIXMAP_DIM, MAX_RENDER_SCALE, RENDER_MAX_PIXELS } from "../render-limits.ts";
import { pageType3Fonts, type Type3FontInfo, type3FontObjNum } from "../type3.ts";
import { recoverType3Font, type Type3Recovered } from "../type3-recovery.ts";
import type { Quad, Rect, RGB, SearchHit, TextBlock, TextLine } from "../types.ts";

// ---------- viewing ----------

/** Renders the page as RGBA (white background). */
export function render(
  ctx: EngineContext,
  index: number,
  scale: number,
): { width: number; height: number; rgba: Uint8ClampedArray } {
  if (!Number.isFinite(scale) || scale <= 0 || scale > MAX_RENDER_SCALE) {
    throw new Error(ctx.t("main.engineBadArguments"));
  }
  const page = ctx.d().loadPage(index);
  let pix: mupdf.Pixmap | null = null;
  let dev: mupdf.DrawDevice | null = null;
  try {
    const bounds = page.getBounds() as [number, number, number, number];
    assertPageRenderBudget(bounds, scale, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, ctx.lang);
    const m = mupdf.Matrix.scale(scale, scale);
    const bbox = mupdf.Rect.transform(bounds, m);
    const ibox: Rect = [Math.floor(bbox[0]), Math.floor(bbox[1]), Math.ceil(bbox[2]), Math.ceil(bbox[3])];
    pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, ibox, true);
    pix.clear(255);
    dev = new mupdf.DrawDevice(m, pix);
    page.run(dev, mupdf.Matrix.identity);
    dev.close();
    return { width: pix.getWidth(), height: pix.getHeight(), rgba: new Uint8ClampedArray(pix.getPixels()) };
  } finally {
    dev?.destroy();
    pix?.destroy();
    page.destroy();
  }
}

export function renderPng(ctx: EngineContext, index: number, scale: number): Uint8Array {
  if (!Number.isFinite(scale) || scale <= 0 || scale > MAX_RENDER_SCALE) {
    throw new Error(ctx.t("main.engineBadArguments"));
  }
  const page = ctx.d().loadPage(index);
  let pix: mupdf.Pixmap | null = null;
  try {
    const bounds = page.getBounds() as [number, number, number, number];
    assertPageRenderBudget(bounds, scale, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, ctx.lang);
    pix = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
    return new Uint8Array(pix.asPNG());
  } finally {
    pix?.destroy();
    page.destroy();
  }
}

/** Does some Type 3 font without /ToUnicode still need automatic recognition? */
export function hasUnmappedType3(ctx: EngineContext, page?: number): boolean {
  if (!ctx.doc || !ctx.type3Info.size) return false;
  const infos =
    page !== undefined
      ? pageType3Fonts(ctx.doc.findPage(page)).map((f) => ctx.type3Info.get(f.objNum) ?? f)
      : [...ctx.type3Info.values()];
  return infos.some((f) => f.needsRecovery && !ctx.type3Cache.has(f.fingerprint));
}

/**
 * Recovers the Unicode (and bold) map of the Type 3 fonts without /ToUnicode using the OCR recogniser.
 * The result is cached by the signature of the font's vectors (survives saving).
 */
export async function recoverType3(ctx: EngineContext, recognize: Recognizer, page?: number): Promise<number> {
  const doc = ctx.d();
  if (!ctx.type3Info.size) return 0;
  const infos =
    page !== undefined
      ? pageType3Fonts(doc.findPage(page)).map((f) => ctx.type3Info.get(f.objNum) ?? f)
      : [...ctx.type3Info.values()];
  let count = 0;
  const done = new Set<string>();
  for (const info of infos) {
    if (!info.needsRecovery || ctx.type3Cache.has(info.fingerprint) || done.has(info.fingerprint)) continue;
    done.add(info.fingerprint);
    const rec = await recoverType3Font(doc, info, recognize);
    if (ctx.doc !== doc) return count; // the document was replaced during the recognition
    ctx.type3Cache.set(info.fingerprint, rec);
    count++;
  }
  return count;
}

export function type3ForFont(
  ctx: EngineContext,
  fontName: string,
): { info: Type3FontInfo; rec?: Type3Recovered } | null {
  const objNum = type3FontObjNum(fontName);
  if (objNum === null) return null;
  const info = ctx.type3Info.get(objNum);
  if (!info) return null;
  return { info, rec: ctx.type3Cache.get(info.fingerprint) };
}

export function pageHasRecoveredType3(ctx: EngineContext, index: number): boolean {
  if (!ctx.type3Cache.size || !ctx.doc) return false;
  return pageType3Fonts(ctx.doc.findPage(index)).some((f) => ctx.type3Cache.has(f.fingerprint));
}

/** Page text in blocks → lines → characters, with the predominant font, size and colour. */
export function pageText(ctx: EngineContext, index: number): TextBlock[] {
  const page = ctx.d().loadPage(index);
  let st: mupdf.StructuredText | null = null;
  try {
    st = page.toStructuredText("preserve-whitespace");
    const blocks: TextBlock[] = [];
    let block: TextBlock | null = null;
    type RawChar = { c: string; quad: Quad; empty?: boolean };
    let line: (Omit<TextLine, "chars"> & { chars: RawChar[]; trimmed?: boolean }) | null = null;
    type StyleCount = { font: string; size: number; color: RGB; count: number; symbolic: boolean };
    let styles: Map<string, StyleCount> | null = null;
    st.walk({
      beginTextBlock(bbox) {
        block = { bbox: bbox as Rect, lines: [] };
      },
      beginLine(bbox) {
        line = { bbox: bbox as Rect, text: "", font: "", size: 0, color: [0, 0, 0], origin: [0, 0], chars: [] };
        styles = new Map();
      },
      onChar: (c, origin, font, size, quad, color) => {
        if (!line || !styles) return;
        const rawFname = font.getName();
        const t3 = type3ForFont(ctx, rawFname);
        let ch = c;
        let fname = rawFname;
        if (t3) {
          const cp0 = c.codePointAt(0) ?? 0;
          const isEmpty =
            cp0 === 0xfffd ||
            t3.info.emptyCodes.has(cp0) ||
            (t3.info.needsRecovery && !t3.info.codeToGlyphName.has(cp0));
          if (isEmpty) {
            line.chars.push({ c: " ", quad: quad as Quad, empty: true });
            line.trimmed = true;
            return;
          }
          ch = t3.rec?.codeToChar.get(cp0) ?? c;
          fname = t3.rec?.boldCodes.has(cp0) ? "Helvetica-Bold" : "Helvetica";
        }
        const rgb = toRGB(color as number[]);
        if (!line.font) {
          line.font = fname;
          line.size = size;
          line.origin = [origin[0], origin[1]];
          line.color = rgb;
        }
        // Counts the predominant style of the line (ignores spaces and private-use characters such as Word bullets)
        const cp = ch.codePointAt(0) ?? 0;
        const isPua = cp >= 0xe000 && cp <= 0xf8ff;
        if (ch.trim() && !isPua) {
          const sym = isSymbolicFont(fname);
          const k = `${fname}|${Math.round(size * 10)}|${rgb.map((v) => Math.round(v * 100)).join(",")}`;
          const prev = styles.get(k);
          if (prev) prev.count++;
          else styles.set(k, { font: fname, size, color: rgb, count: 1, symbolic: sym });
        }
        line.chars.push({ c: ch, quad: quad as Quad });
      },
      endLine() {
        if (block && line?.chars.length) {
          // Removes empty glyphs (.notdef of Type 3 fonts) at the ends and joins repeated spaces in the middle.
          let raw = line.chars;
          if (line.trimmed) {
            let a = 0,
              b = raw.length - 1;
            while (a <= b && raw[a].empty) a++;
            while (b >= a && raw[b].empty) b--;
            const compacted: RawChar[] = [];
            for (let k = a; k <= b; k++) {
              if (raw[k].empty && compacted.length && compacted[compacted.length - 1].empty) continue;
              compacted.push(raw[k]);
            }
            raw = compacted;
          }
          if (raw.length && raw.some((x) => !x.empty)) {
            const list = styles ? [...styles.values()] : [];
            const nonSym = list.filter((s) => !s.symbolic);
            const pool = nonSym.length ? nonSym : list;
            if (pool.length) {
              pool.sort((a, b) => b.count - a.count);
              line.font = pool[0].font;
              line.size = pool[0].size;
              line.color = pool[0].color;
            }
            const cleanChars = raw.map(({ c: cc, quad: q }) => ({ c: cc, quad: q }));
            const bbox = line.trimmed ? quadsBounds(raw.filter((x) => !x.empty).map((x) => x.quad)) : line.bbox;
            block.lines.push({
              bbox,
              text: cleanChars.map((x) => x.c).join(""),
              font: line.font,
              size: line.size,
              color: line.color,
              origin: line.origin,
              chars: cleanChars,
            });
          }
        }
        line = null;
        styles = null;
      },
      endTextBlock() {
        if (block?.lines.length) blocks.push(block);
        block = null;
      },
    });
    return splitTextBlocks(blocks);
  } finally {
    st?.destroy();
    page.destroy();
  }
}

function searchPage(ctx: EngineContext, i: number, needle: string, qLower: string, hits: SearchHit[]): void {
  if (pageHasRecoveredType3(ctx, i)) {
    for (const b of ctx.engine.pageText(i)) {
      for (const l of b.lines) {
        const lower = l.text.toLowerCase();
        for (let pos = lower.indexOf(qLower); pos >= 0; pos = lower.indexOf(qLower, pos + qLower.length)) {
          const slice = l.chars.slice(pos, pos + qLower.length);
          if (slice.length) hits.push({ page: i, quads: [mergeQuads(slice.map((ch) => ch.quad))] });
        }
      }
    }
    return;
  }
  const page = ctx.d().loadPage(i);
  try {
    for (const hit of page.search(needle, null)) hits.push({ page: i, quads: hit as Quad[] });
  } finally {
    page.destroy();
  }
}

export function search(ctx: EngineContext, needle: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const q = needle.trim();
  if (!q) return hits;
  const qLower = q.toLowerCase();
  const n = ctx.d().countPages();
  for (let i = 0; i < n; i++) searchPage(ctx, i, needle, qLower, hits);
  return hits;
}

/** Cooperative async variant of `search` for worker scheduling (yields between pages without blocking urgent renders). */
export async function searchAsync(
  ctx: EngineContext,
  needle: string,
  hooks?: { shouldYield?: () => boolean; yieldIfNeeded?: () => Promise<void> },
): Promise<SearchHit[]> {
  const hits: SearchHit[] = [];
  const q = needle.trim();
  if (!q) return hits;
  const qLower = q.toLowerCase();
  const doc = ctx.d();
  const n = doc.countPages();
  for (let i = 0; i < n; i++) {
    if (i > 0 && hooks?.yieldIfNeeded && (!hooks.shouldYield || hooks.shouldYield())) {
      await hooks.yieldIfNeeded();
      if (ctx.doc !== doc) return [];
    }
    searchPage(ctx, i, needle, qLower, hits);
  }
  return hits;
}
