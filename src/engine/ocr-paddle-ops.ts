// Pure tensor, bilinear resize, connected-components BFS, adaptive batching, and CTC decode helpers
// for the offline PaddleOCR (PP-OCRv4 Det + PP-OCRv5 Latin Rec + PP-LCNet DocOri) pipeline.
import type { OcrWord } from "./core.ts";

export const DET_MEAN = [0.485, 0.456, 0.406] as const;
export const DET_STD = [0.229, 0.224, 0.225] as const;
export const DET_MAX_SIDE = 1280;
export const REC_HEIGHT = 48;

const DET_INV_B = 1 / (255 * DET_STD[2]);
const DET_INV_G = 1 / (255 * DET_STD[1]);
const DET_INV_R = 1 / (255 * DET_STD[0]);
const DET_OFF_B = DET_MEAN[2] / DET_STD[2];
const DET_OFF_G = DET_MEAN[1] / DET_STD[1];
const DET_OFF_R = DET_MEAN[0] / DET_STD[0];
const REC_SCALE = 1 / 127.5;

export interface TextBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  score: number;
}

export interface IndexedTextBox {
  box: TextBox;
  origIdx: number;
  targetW: number;
}

export interface RecBatchPlan {
  items: IndexedTextBox[];
  maxW: number;
}

export interface DetScratch {
  data: Float32Array;
  visited: Uint8Array;
  queue: Int32Array;
  x0: Int32Array;
  x1: Int32Array;
  fx: Float32Array;
}

export interface RecScratch {
  data: Float32Array;
  x0: Int32Array;
  x1: Int32Array;
  fx: Float32Array;
}

export function createDetScratch(): DetScratch {
  return {
    data: new Float32Array(0),
    visited: new Uint8Array(0),
    queue: new Int32Array(0),
    x0: new Int32Array(0),
    x1: new Int32Array(0),
    fx: new Float32Array(0),
  };
}

export function resetDetScratch(s: DetScratch): void {
  s.data = new Float32Array(0);
  s.visited = new Uint8Array(0);
  s.queue = new Int32Array(0);
  s.x0 = new Int32Array(0);
  s.x1 = new Int32Array(0);
  s.fx = new Float32Array(0);
}

export function createRecScratch(): RecScratch {
  return {
    data: new Float32Array(0),
    x0: new Int32Array(0),
    x1: new Int32Array(0),
    fx: new Float32Array(0),
  };
}

export function resetRecScratch(s: RecScratch): void {
  s.data = new Float32Array(0);
  s.x0 = new Int32Array(0);
  s.x1 = new Int32Array(0);
  s.fx = new Float32Array(0);
}

export function softmax4(v: Float32Array): number[] {
  // If the model already returns probabilities in [0..1] summing to ~1, return them directly; else apply softmax.
  let sum = 0;
  let inUnit = true;
  for (let i = 0; i < 4; i++) {
    if (v[i] < 0 || v[i] > 1.001) inUnit = false;
    sum += v[i];
  }
  if (inUnit && Math.abs(sum - 1) < 0.02) return [v[0], v[1], v[2], v[3]];
  const mx = Math.max(v[0], v[1], v[2], v[3]);
  const e0 = Math.exp(v[0] - mx);
  const e1 = Math.exp(v[1] - mx);
  const e2 = Math.exp(v[2] - mx);
  const e3 = Math.exp(v[3] - mx);
  const s = e0 + e1 + e2 + e3;
  return [e0 / s, e1 / s, e2 / s, e3 / s];
}

function fillXLookup(
  x0Tab: Int32Array,
  x1Tab: Int32Array,
  fxTab: Float32Array,
  count: number,
  origin: number,
  step: number,
  maxX: number,
  comps: number,
): void {
  for (let x = 0; x < count; x++) {
    const sx = Math.max(0, Math.min(maxX, origin + (x + 0.5) * step - 0.5));
    const ix0 = sx | 0;
    const ix1 = ix0 < maxX ? ix0 + 1 : maxX;
    x0Tab[x] = ix0 * comps;
    x1Tab[x] = ix1 * comps;
    fxTab[x] = sx - ix0;
  }
}

/** Builds a [1, 3, 224, 224] BGR ImageNet-normalized tensor for PP-LCNet DocOri. */
export function buildOriTensorData(
  rgb: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  comps: number,
): Float32Array {
  const S = 224;
  const data = new Float32Array(3 * S * S);
  const plane = S * S;
  const plane2 = 2 * plane;
  const sxTab = new Int32Array(S);
  for (let x = 0; x < S; x++) sxTab[x] = Math.min(width - 1, Math.floor((x * width) / S)) * comps;

  const isRgb = comps >= 3;
  for (let y = 0; y < S; y++) {
    const syRow = Math.min(height - 1, Math.floor((y * height) / S)) * width * comps;
    const dstRow = y * S;
    for (let x = 0; x < S; x++) {
      const idx = syRow + sxTab[x];
      const p = dstRow + x;
      const r = rgb[idx];
      const g = isRgb ? rgb[idx + 1] : r;
      const b = isRgb ? rgb[idx + 2] : r;
      data[p] = b * DET_INV_B - DET_OFF_B;
      data[plane + p] = g * DET_INV_G - DET_OFF_G;
      data[plane2 + p] = r * DET_INV_R - DET_OFF_R;
    }
  }
  return data;
}

/** Resizes and normalizes the page image into a [1, 3, dstH, dstW] BGR float32 view backed by `scratch`. */
export function buildDetTensorData(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  comps: number,
  scratch: DetScratch,
): { data: Float32Array; dstW: number; dstH: number; scaleX: number; scaleY: number } {
  const longest = Math.max(srcW, srcH);
  const ratio = longest > DET_MAX_SIDE ? DET_MAX_SIDE / longest : 1;
  const dstW = Math.max(32, Math.round((srcW * ratio) / 32) * 32);
  const dstH = Math.max(32, Math.round((srcH * ratio) / 32) * 32);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;
  const plane = dstW * dstH;
  const plane2 = 2 * plane;
  const needed = 3 * plane;

  if (scratch.data.length < needed) scratch.data = new Float32Array(needed);
  if (scratch.x0.length < dstW) {
    scratch.x0 = new Int32Array(dstW);
    scratch.x1 = new Int32Array(dstW);
    scratch.fx = new Float32Array(dstW);
  }
  const { x0: x0Tab, x1: x1Tab, fx: fxTab } = scratch;
  fillXLookup(x0Tab, x1Tab, fxTab, dstW, 0, scaleX, srcW - 1, comps);

  const data = scratch.data;
  const maxY = srcH - 1;
  const rowStride = srcW * comps;
  const isRgb = comps >= 3;

  for (let y = 0; y < dstH; y++) {
    const sy = Math.max(0, Math.min(maxY, (y + 0.5) * scaleY - 0.5));
    const y0 = sy | 0;
    const y1 = y0 < maxY ? y0 + 1 : maxY;
    const fy = sy - y0;
    const r0 = y0 * rowStride;
    const r1 = y1 * rowStride;
    const dstRow = y * dstW;
    if (!isRgb) {
      for (let x = 0; x < dstW; x++) {
        const ox0 = x0Tab[x];
        const ox1 = x1Tab[x];
        const fx = fxTab[x];
        const t0 = src[r0 + ox0];
        const b0 = src[r1 + ox0];
        const top = t0 + (src[r0 + ox1] - t0) * fx;
        const bot = b0 + (src[r1 + ox1] - b0) * fx;
        const v = top + (bot - top) * fy;
        const p = dstRow + x;
        data[p] = v * DET_INV_B - DET_OFF_B;
        data[plane + p] = v * DET_INV_G - DET_OFF_G;
        data[plane2 + p] = v * DET_INV_R - DET_OFF_R;
      }
    } else {
      for (let x = 0; x < dstW; x++) {
        const ox0 = x0Tab[x];
        const ox1 = x1Tab[x];
        const fx = fxTab[x];
        const i00 = r0 + ox0;
        const i10 = r0 + ox1;
        const i01 = r1 + ox0;
        const i11 = r1 + ox1;
        const r = bilerp(src[i00], src[i10], src[i01], src[i11], fx, fy);
        const g = bilerp(src[i00 + 1], src[i10 + 1], src[i01 + 1], src[i11 + 1], fx, fy);
        const b = bilerp(src[i00 + 2], src[i10 + 2], src[i01 + 2], src[i11 + 2], fx, fy);
        const p = dstRow + x;
        data[p] = b * DET_INV_B - DET_OFF_B;
        data[plane + p] = g * DET_INV_G - DET_OFF_G;
        data[plane2 + p] = r * DET_INV_R - DET_OFF_R;
      }
    }
  }

  return { data: data.subarray(0, needed), dstW, dstH, scaleX, scaleY };
}

/** Extracts text line boxes from the DBNet++ probability map via division-free 8-neighbor BFS. */
export function extractTextBoxes(
  prob: Float32Array,
  dstW: number,
  dstH: number,
  srcW: number,
  srcH: number,
  scaleX: number,
  scaleY: number,
  scratch: DetScratch,
): TextBox[] {
  const area = dstW * dstH;
  if (scratch.visited.length < area) {
    scratch.visited = new Uint8Array(area);
    scratch.queue = new Int32Array(area);
  }
  const visited = scratch.visited;
  visited.fill(0, 0, area);
  const queue = scratch.queue;

  const thresh = 0.3;
  const boxes: TextBox[] = [];
  const lastX = dstW - 1;
  const lastY = dstH - 1;

  for (let y = 0; y < dstH; y++) {
    const row = y * dstW;
    for (let x = 0; x < dstW; x++) {
      const start = row + x;
      if (visited[start] || prob[start] < thresh) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = (y << 16) | x;
      visited[start] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;
      let probSum = 0;

      while (head < tail) {
        const packed = queue[head++];
        const cx = packed & 0xffff;
        const cy = packed >>> 16;
        const cur = cy * dstW + cx;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        count++;
        probSum += prob[cur];

        const yMin = cy > 0 ? cy - 1 : 0;
        const yMax = cy < lastY ? cy + 1 : lastY;
        const xMin = cx > 0 ? cx - 1 : 0;
        const xMax = cx < lastX ? cx + 1 : lastX;
        for (let ny = yMin; ny <= yMax; ny++) {
          const nRow = ny * dstW;
          const nyShift = ny << 16;
          for (let nx = xMin; nx <= xMax; nx++) {
            const ni = nRow + nx;
            if (!visited[ni] && prob[ni] >= thresh) {
              visited[ni] = 1;
              queue[tail++] = nyShift | nx;
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (bw < 3 || bh < 3 || count < 8) continue;
      const score = probSum / count;
      if (score < 0.5) continue;

      // DBNet unclip expansion: the probability map predicts the shrunken text core.
      const boxArea = bw * bh;
      const perim = 2 * (bw + bh);
      const unclip = (boxArea * 1.55) / Math.max(1, perim);
      const expY = Math.min(unclip, bh * 0.55 + 2);
      const expX = Math.min(unclip * 1.15, Math.max(bh * 0.65, 5));

      const x0 = Math.max(0, Math.floor((minX - expX) * scaleX));
      const y0 = Math.max(0, Math.floor((minY - expY) * scaleY));
      const x1 = Math.min(srcW, Math.ceil((maxX + 1 + expX) * scaleX));
      const y1 = Math.min(srcH, Math.ceil((maxY + 1 + expY) * scaleY));
      if (x1 - x0 < 4 || y1 - y0 < 4) continue;
      boxes.push({ x0, y0, x1, y1, score });
    }
  }

  // Sort in reading order (lines top-to-bottom, left-to-right).
  boxes.sort((a, b) => {
    const midA = (a.y0 + a.y1) / 2;
    const midB = (b.y0 + b.y1) / 2;
    const hRef = Math.min(a.y1 - a.y0, b.y1 - b.y0);
    if (Math.abs(midA - midB) < hRef * 0.55) return a.x0 - b.x0;
    return midA - midB;
  });
  return boxes;
}

/**
 * Width-adaptive dynamic batching for PP-OCRv5 SVTR recognition.
 * Keeping batch size <= 4 and bounding width spread prevents wide lines from inflating
 * attention compute and L3 cache footprint for shorter lines in the same batch.
 */
export function planRecBatches(
  boxes: TextBox[],
  maxBatch = 4,
  maxWidthRatio = 1.35,
  maxPaddedCols = 8000,
): RecBatchPlan[] {
  const indexed: IndexedTextBox[] = boxes.map((box, origIdx) => {
    const bw = Math.max(1, box.x1 - box.x0);
    const bh = Math.max(1, box.y1 - box.y0);
    const targetW = Math.max(16, Math.min(1920, Math.ceil((bw / bh) * REC_HEIGHT)));
    return { box, origIdx, targetW };
  });
  indexed.sort((a, b) => a.targetW - b.targetW);

  const plans: RecBatchPlan[] = [];
  let cur: IndexedTextBox[] = [];
  const flush = () => {
    if (!cur.length) return;
    plans.push({ items: cur, maxW: Math.max(32, Math.ceil(cur[cur.length - 1].targetW / 4) * 4) });
    cur = [];
  };

  for (const item of indexed) {
    if (!cur.length) {
      cur.push(item);
      continue;
    }
    const nextLen = cur.length + 1;
    const nextMaxW = Math.max(32, Math.ceil(item.targetW / 4) * 4);
    const ratioOk = item.targetW <= cur[0].targetW * maxWidthRatio + 48;
    const budgetOk = nextLen * nextMaxW <= maxPaddedCols;
    if (nextLen <= maxBatch && ratioOk && budgetOk) cur.push(item);
    else {
      flush();
      cur.push(item);
    }
  }
  flush();
  return plans;
}

/** Crops and bilinearly resizes a batch of text boxes into [B, 3, REC_HEIGHT, maxW] normalized to [-1, 1]. */
export function fillRecBatchTensorData(
  src: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  comps: number,
  batch: RecBatchPlan,
  scratch: RecScratch,
): { data: Float32Array; batchSize: number; maxW: number } {
  const B = batch.items.length;
  const maxW = batch.maxW;
  const plane = REC_HEIGHT * maxW;
  const plane2 = 2 * plane;
  const totalLen = B * 3 * plane;

  if (scratch.data.length < totalLen) scratch.data = new Float32Array(totalLen);
  if (scratch.x0.length < maxW) {
    scratch.x0 = new Int32Array(maxW);
    scratch.x1 = new Int32Array(maxW);
    scratch.fx = new Float32Array(maxW);
  }
  const batchData = scratch.data;
  batchData.fill(0, 0, totalLen); // padding = 0.0 (mid-grey after v / 127.5 - 1)

  const { x0: x0Tab, x1: x1Tab, fx: fxTab } = scratch;
  const maxX = srcW - 1;
  const maxY = srcH - 1;
  const rowStride = srcW * comps;
  const isRgb = comps >= 3;

  for (let bi = 0; bi < B; bi++) {
    const { box, targetW } = batch.items[bi];
    const bw = box.x1 - box.x0;
    const bh = box.y1 - box.y0;
    const baseOff = bi * 3 * plane;
    fillXLookup(x0Tab, x1Tab, fxTab, targetW, box.x0, bw / targetW, maxX, comps);
    const yStep = bh / REC_HEIGHT;

    for (let y = 0; y < REC_HEIGHT; y++) {
      const sy = Math.max(0, Math.min(maxY, box.y0 + (y + 0.5) * yStep - 0.5));
      const y0 = sy | 0;
      const y1 = y0 < maxY ? y0 + 1 : maxY;
      const fy = sy - y0;
      const r0 = y0 * rowStride;
      const r1 = y1 * rowStride;
      const dstRow = baseOff + y * maxW;
      if (!isRgb) {
        for (let x = 0; x < targetW; x++) {
          const ox0 = x0Tab[x];
          const ox1 = x1Tab[x];
          const fx = fxTab[x];
          const t0 = src[r0 + ox0];
          const b0 = src[r1 + ox0];
          const top = t0 + (src[r0 + ox1] - t0) * fx;
          const bot = b0 + (src[r1 + ox1] - b0) * fx;
          const n = (top + (bot - top) * fy) * REC_SCALE - 1;
          const p = dstRow + x;
          batchData[p] = n;
          batchData[p + plane] = n;
          batchData[p + plane2] = n;
        }
      } else {
        for (let x = 0; x < targetW; x++) {
          const ox0 = x0Tab[x];
          const ox1 = x1Tab[x];
          const fx = fxTab[x];
          const i00 = r0 + ox0;
          const i10 = r0 + ox1;
          const i01 = r1 + ox0;
          const i11 = r1 + ox1;
          const r = bilerp(src[i00], src[i10], src[i01], src[i11], fx, fy);
          const g = bilerp(src[i00 + 1], src[i10 + 1], src[i01 + 1], src[i11 + 1], fx, fy);
          const b = bilerp(src[i00 + 2], src[i10 + 2], src[i01 + 2], src[i11 + 2], fx, fy);
          const p = dstRow + x;
          batchData[p] = b * REC_SCALE - 1;
          batchData[p + plane] = g * REC_SCALE - 1;
          batchData[p + plane2] = r * REC_SCALE - 1;
        }
      }
    }
  }

  return { data: batchData.subarray(0, totalLen), batchSize: B, maxW };
}

/** Decodes greedy CTC and splits the line into single words with boxes proportional to CTC steps. */
export function decodeCtcToWords(
  data: Float32Array,
  batchIdx: number,
  seqLen: number,
  validSteps: number,
  numClasses: number,
  dict: string[],
  box: TextBox,
): OcrWord[] {
  const base = batchIdx * seqLen * numClasses;
  const tokens: { ch: string; step: number; prob: number }[] = [];
  let prevIdx = 0;

  for (let t = 0; t < validSteps; t++) {
    const off = base + t * numClasses;
    let bestIdx = 0;
    let bestVal = data[off];
    for (let c = 1; c < numClasses; c++) {
      const v = data[off + c];
      if (v > bestVal) {
        bestVal = v;
        bestIdx = c;
      }
    }
    if (bestIdx !== 0 && bestIdx !== prevIdx) {
      const ch = dict[bestIdx] ?? "";
      if (ch) tokens.push({ ch, step: t, prob: bestVal });
    }
    prevIdx = bestIdx;
  }

  if (!tokens.length) return [];

  const words: OcrWord[] = [];
  const bw = box.x1 - box.x0;
  let cur: typeof tokens = [];

  const flush = () => {
    if (!cur.length) return;
    const text = cur
      .map((x) => x.ch)
      .join("")
      .trim();
    if (text) {
      const conf = (cur.reduce((s, x) => s + Math.min(1, Math.max(0, x.prob)), 0) / cur.length) * 100;
      const firstStep = cur[0].step;
      const lastStep = cur[cur.length - 1].step;
      const wx0 = box.x0 + (firstStep / validSteps) * bw;
      const wx1 = box.x0 + (Math.min(validSteps, lastStep + 1.2) / validSteps) * bw;
      words.push({
        text,
        bbox: [wx0, box.y0, Math.max(wx0 + 2, wx1), box.y1],
        confidence: conf,
      });
    }
    cur = [];
  };

  for (const tok of tokens) {
    if (tok.ch === " ") flush();
    else cur.push(tok);
  }
  flush();
  return words;
}

function bilerp(v00: number, v10: number, v01: number, v11: number, fx: number, fy: number): number {
  const top = v00 + (v10 - v00) * fx;
  const bot = v01 + (v11 - v01) * fx;
  return top + (bot - top) * fy;
}
