// Tests of the Foxit-style print rules (ranges, subset, booklet, poster and scale).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeBookletSpreads,
  computeScalePct,
  computeTileGrid,
  defaultPrintOptions,
  multipleGrid,
  parsePageRanges,
  resolvePaperMm,
  resolvePrintPages,
} from "../src/shared/print-types.ts";

test("parsePageRanges reads single pages and ranges, and removes duplicates", () => {
  assert.deepEqual(parsePageRanges("1, 3-5, 9, 4", 10), [0, 2, 3, 4, 8]);
  assert.deepEqual(parsePageRanges("5-3", 10), [4, 3, 2]);
  assert.deepEqual(parsePageRanges("99, 0, abc", 5), []);
});

test("resolvePrintPages applies the range, odd/even and reverse order", () => {
  const base = defaultPrintOptions(2);
  assert.deepEqual(resolvePrintPages(base, 5), [0, 1, 2, 3, 4]);
  assert.deepEqual(resolvePrintPages({ ...base, rangeMode: "current" }, 5), [2]);
  assert.deepEqual(resolvePrintPages({ ...base, subset: "odd" }, 6), [0, 2, 4]);
  assert.deepEqual(resolvePrintPages({ ...base, subset: "even", reverse: true }, 6), [5, 3, 1]);
});

test("computeScalePct and resolvePaperMm compute the real scale and auto-rotation", () => {
  const landPaper = resolvePaperMm("A4", "auto", true, 297, 210);
  assert.equal(landPaper.landscape, true);
  assert.equal(landPaper.w, 297);
  assert.equal(landPaper.h, 210);

  const fit = computeScalePct(297, 210, 297, 210, "fit", 100, 5);
  assert.ok(fit > 95 && fit < 96, `expected ~95.24%, got ${fit}`);
  assert.equal(computeScalePct(297, 210, 297, 210, "none", 100), 100);
  assert.equal(computeScalePct(100, 100, 297, 210, "shrink", 100), 100);
});

test("computeTileGrid splits large plans (A2/A3) into A4 sheets with overlap", () => {
  const g = computeTileGrid(420, 297, 297, 210, 100, 5, 6);
  assert.equal(g.cols, 2);
  assert.equal(g.rows, 2);
});

test("computeBookletSpreads and multipleGrid lay out the booklet and N-up correctly", () => {
  // 4 pages → front [4, 1], back [2, 3]
  assert.deepEqual(computeBookletSpreads([0, 1, 2, 3], "left", "both"), [
    [3, 0],
    [1, 2],
  ]);
  assert.deepEqual(computeBookletSpreads([0, 1, 2], "left", "front"), [[null, 0]]);
  assert.deepEqual(multipleGrid(6, true), { cols: 3, rows: 2 });
  assert.deepEqual(multipleGrid(6, false), { cols: 2, rows: 3 });
});
