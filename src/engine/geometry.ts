import { fontStyle } from "./fontname.ts";
import type { Quad, Rect, RGB, TextBlock, TextLine } from "./types.ts";

// ---------- utilities ----------

export function quadsBounds(quads: Quad[]): Rect {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const q of quads) {
    for (let i = 0; i < 8; i += 2) {
      if (q[i] < x0) x0 = q[i];
      if (q[i] > x1) x1 = q[i];
      if (q[i + 1] < y0) y0 = q[i + 1];
      if (q[i + 1] > y1) y1 = q[i + 1];
    }
  }
  return x0 < Infinity ? [x0, y0, x1, y1] : [0, 0, 0, 0];
}

export function mergeQuads(quads: Quad[]): Quad {
  const [x0, y0, x1, y1] = quadsBounds(quads);
  return [x0, y0, x1, y0, x0, y1, x1, y1];
}

function linesBounds(lines: TextLine[]): Rect {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const l of lines) {
    if (l.bbox[0] < x0) x0 = l.bbox[0];
    if (l.bbox[1] < y0) y0 = l.bbox[1];
    if (l.bbox[2] > x1) x1 = l.bbox[2];
    if (l.bbox[3] > y1) y1 = l.bbox[3];
  }
  return x0 < Infinity ? [x0, y0, x1, y1] : [0, 0, 0, 0];
}

/**
 * Splits text blocks that MuPDF joined by mistake (e.g. form fields/tables linked by
 * empty spacers, parallel columns with no horizontal overlap or a small label stuck to
 * a larger/bold value). Keeps continuous paragraphs intact.
 */
export function splitTextBlocks(blocks: TextBlock[]): TextBlock[] {
  const out: TextBlock[] = [];
  for (const b of blocks) {
    if (!b.lines.length) continue;
    let cur: TextLine[] = [b.lines[0]];
    for (let i = 1; i < b.lines.length; i++) {
      const prev = cur[cur.length - 1];
      const next = b.lines[i];
      const maxSz = Math.max(prev.size, next.size, 1);
      const minSz = Math.max(Math.min(prev.size, next.size), 1);
      const vGap = next.bbox[1] - prev.bbox[3];
      const backJump = next.bbox[3] < prev.bbox[1];
      const hOverlap = Math.min(prev.bbox[2], next.bbox[2]) >= Math.max(prev.bbox[0], next.bbox[0]) - 2;
      const sizeJump = maxSz / minSz > 1.22;
      const weightChanged = fontStyle(prev.font).bold !== fontStyle(next.font).bold;
      if (vGap > maxSz * 0.85 || backJump || !hOverlap || sizeJump || weightChanged) {
        out.push({ bbox: linesBounds(cur), lines: cur });
        cur = [next];
      } else {
        cur.push(next);
      }
    }
    out.push({ bbox: linesBounds(cur), lines: cur });
  }
  return out;
}

export function toRGB(c: number[]): RGB {
  if (!c || c.length === 0) return [0, 0, 0];
  if (c.length === 1) return [c[0], c[0], c[0]];
  if (c.length === 4) {
    // approximate CMYK
    const [C, M, Y, K] = c;
    return [(1 - C) * (1 - K), (1 - M) * (1 - K), (1 - Y) * (1 - K)];
  }
  return [c[0], c[1], c[2]];
}

export const pad = (r: Rect, p: number): Rect => [r[0] - p, r[1] - p, r[2] + p, r[3] + p];
