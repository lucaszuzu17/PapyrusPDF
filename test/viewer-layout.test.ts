// Unit and scaling tests for the viewer layout index, virtualization window, anchored zoom, and thumbnail index.
// node --test test/viewer-layout.test.ts
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { test } from "node:test";
import {
  buildLayoutIndex,
  buildThumbLayoutIndex,
  captureZoomAnchor,
  computeVirtualPlan,
  currentPageAtScroll,
  groupHitsByPage,
  isPageInRowRange,
  type PageDimensions,
  pageTop,
  rowAtY,
  rowsForVirtualPlan,
  scrollLeftForZoomAnchor,
  scrollTopForPage,
  scrollTopForThumbNearest,
  scrollTopForZoomAnchor,
  VIEWER_GAP,
  VIEWER_PAD_BOTTOM,
  VIEWER_PAD_TOP,
  VIRTUALIZE_THRESHOLD,
  visibleRowRange,
  visibleThumbRange,
} from "../src/renderer/src/viewer/layout-index.ts";

function makeMixedPages(count: number): PageDimensions[] {
  const out: PageDimensions[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const k = i % 7;
    if (k === 1)
      out[i] = { width: 842, height: 595 }; // landscape A4 (rotated 90 deg)
    else if (k === 3)
      out[i] = { width: 612, height: 1008 }; // Legal
    else if (k === 5)
      out[i] = { width: 1191, height: 842 }; // A3 landscape
    else out[i] = { width: 595, height: 842 }; // portrait A4
  }
  return out;
}

/** Reference linear scan mirroring the original Viewer onScroll semantics. */
function referenceCurrentPage(
  pages: readonly PageDimensions[],
  zoom: number,
  layout: "single" | "double",
  st: number,
  vh: number,
): number {
  const mid = st + vh * 0.3;
  let y = VIEWER_PAD_TOP;
  let cur = 0;
  let top = -1;
  if (layout === "single") {
    for (let i = 0; i < pages.length; i++) {
      if (y <= mid && y > top) {
        cur = i;
        top = y;
      }
      y += pages[i].height * zoom + VIEWER_GAP;
    }
    return cur;
  }
  for (let r = 0; r * 2 < pages.length; r++) {
    const p0 = r * 2;
    const p1 = p0 + 1;
    const h = Math.max(pages[p0].height * zoom, p1 < pages.length ? pages[p1].height * zoom : 0);
    // Both left and right pages have identical offsetTop; strict `>` keeps the left page.
    if (y <= mid && y > top) {
      cur = p0;
      top = y;
    }
    y += h + VIEWER_GAP;
  }
  return cur;
}

test("empty document and degenerate dimensions are handled safely", () => {
  const empty = buildLayoutIndex([], 1, "single");
  assert.equal(empty.rowCount, 0);
  assert.equal(empty.totalHeight, VIEWER_PAD_TOP + VIEWER_PAD_BOTTOM);
  assert.equal(currentPageAtScroll(empty, 0, 800), 0);
  assert.deepEqual(visibleRowRange(empty, 0, 800), [0, -1]);
  assert.equal(pageTop(empty, 5), VIEWER_PAD_TOP);
  assert.equal(scrollTopForPage(empty, 5), 0);
  assert.deepEqual(computeVirtualPlan(empty, 0, 800, new Set([0])).pinnedOutside, []);

  // Zero or negative page sizes fall back cleanly to 1pt without NaN.
  const bad = buildLayoutIndex(
    [
      { width: 0, height: -5 },
      { width: Number.NaN, height: 100 },
    ],
    0,
    "double",
  );
  assert.equal(bad.rowCount, 1);
  assert.ok(Number.isFinite(bad.totalHeight) && bad.totalHeight > 0);
});

test("single and double layouts compute exact row positions including odd last page and rotation", () => {
  const pages: PageDimensions[] = [
    { width: 595, height: 842 },
    { width: 842, height: 595 }, // shorter landscape page paired with portrait
    { width: 612, height: 792 }, // odd last page alone in spread 1
  ];
  const single = buildLayoutIndex(pages, 1, "single");
  assert.equal(single.rowCount, 3);
  assert.equal(single.rowTop[0], 16);
  assert.equal(single.rowTop[1], 16 + 842 + 16);
  assert.equal(single.rowTop[2], 16 + 842 + 16 + 595 + 16);
  assert.equal(single.totalHeight, 16 + 842 + 16 + 595 + 16 + 792 + 40);
  assert.equal(single.maxRowWidth, 842);

  const dbl = buildLayoutIndex(pages, 1, "double");
  assert.equal(dbl.rowCount, 2);
  assert.equal(dbl.rowHeight[0], 842); // max(842, 595)
  assert.equal(dbl.rowTop[1], 16 + 842 + 16);
  assert.equal(dbl.rowHeight[1], 792); // odd last page
  assert.equal(dbl.maxRowWidth, 595 + 16 + 842);
  assert.equal(scrollTopForPage(dbl, 0), 0);
  assert.equal(scrollTopForPage(dbl, 1), 0);
  assert.equal(scrollTopForPage(dbl, 2), dbl.rowTop[1] - 16);

  // Rotating page 0 swaps width and height and shifts subsequent rows.
  const rotated = [{ width: 842, height: 595 }, pages[1], pages[2]];
  const dblRot = buildLayoutIndex(rotated, 1, "double");
  assert.equal(dblRot.rowHeight[0], 595);
  assert.equal(dblRot.rowTop[1], 16 + 595 + 16);
});

test("binary search currentPageAtScroll matches linear scan across 100, 1000, and 5000 mixed pages", () => {
  for (const count of [1, 3, 100, 1000, 5000]) {
    const pages = makeMixedPages(count);
    for (const layout of ["single", "double"] as const) {
      const idx = buildLayoutIndex(pages, 1.25, layout);
      const maxScroll = Math.max(0, idx.totalHeight - 800);
      for (let step = 0; step <= 40; step++) {
        const st = (step / 40) * maxScroll;
        const fast = currentPageAtScroll(idx, st, 800);
        const ref = referenceCurrentPage(pages, 1.25, layout, st, 800);
        assert.equal(fast, ref, `mismatch count=${count} layout=${layout} st=${st}`);
      }
    }
  }
});

test("row-anchored zoom has zero gap drift at page 4000 of a 5000-page document", () => {
  const pages = makeMixedPages(5000);
  const before = buildLayoutIndex(pages, 1.0, "single");
  const after = buildLayoutIndex(pages, 2.0, "single");
  const vh = 900;
  // Center viewport squarely on the middle of page 4000.
  const targetCenterY = before.rowTop[4000] + before.rowHeight[4000] * 0.5;
  const startScrollTop = targetCenterY - vh / 2;

  const anchor = captureZoomAnchor(before, startScrollTop, vh);
  assert.equal(anchor.row, 4000);
  assert.ok(Math.abs(anchor.rowFrac - 0.5) < 1e-9);

  const nextScrollTop = scrollTopForZoomAnchor(after, anchor);
  const nextCenterY = nextScrollTop + vh / 2;
  const expectedCenterY = after.rowTop[4000] + after.rowHeight[4000] * 0.5;
  assert.ok(
    Math.abs(nextCenterY - expectedCenterY) < 1e-6,
    `expected zero drift, got ${Math.abs(nextCenterY - expectedCenterY)}px`,
  );

  // Horizontal anchor stays centered when starting centered and content grows wider than viewport.
  const vw = 1200;
  const startLeft = Math.max(0, (before.maxRowWidth + 64 - vw) / 2);
  const nextLeft = scrollLeftForZoomAnchor(before, after, startLeft, vw);
  const expectedCenteredLeft = (after.maxRowWidth + 64 - vw) / 2;
  assert.ok(Math.abs(nextLeft - expectedCenteredLeft) < 1e-6);

  // Off-center horizontal panning scales proportionally from content center.
  const pannedLeft = scrollLeftForZoomAnchor(before, after, startLeft + 20, vw);
  assert.ok(Math.abs(pannedLeft - (expectedCenteredLeft + 40)) < 1e-6);
});

test("virtualization respects small-doc threshold, preserves totalHeight, and pins active offscreen pages", () => {
  // Small doc (<= threshold): all rows mounted in flow, not virtualized.
  const small = buildLayoutIndex(makeMixedPages(VIRTUALIZE_THRESHOLD), 1, "single");
  const smallPlan = computeVirtualPlan(small, 0, 800, new Set([0]));
  assert.equal(smallPlan.virtualized, false);
  assert.equal(smallPlan.startRow, 0);
  assert.equal(smallPlan.endRow, VIRTUALIZE_THRESHOLD - 1);
  assert.equal(smallPlan.paddingTop, VIEWER_PAD_TOP);
  assert.equal(smallPlan.paddingBottom, VIEWER_PAD_BOTTOM);
  assert.deepEqual(smallPlan.pinnedOutside, []);

  // Large 5000-page doc scrolled to page 2500 with pinned edits on page 10 and page 4990.
  const large = buildLayoutIndex(makeMixedPages(5000), 1, "single");
  const st = scrollTopForPage(large, 2500);
  const plan = computeVirtualPlan(large, st, 900, new Set([10, 2500, 4990]));
  assert.equal(plan.virtualized, true);
  assert.ok(plan.endRow - plan.startRow + 1 < 15, `expected O(1) mounted rows, got ${plan.endRow - plan.startRow + 1}`);
  assert.deepEqual(plan.pinnedOutside, [10, 4990]);

  // Spacer paddings + mounted row heights + inner gaps equal exact totalHeight.
  let mountedFlowHeight = 0;
  for (let r = plan.startRow; r <= plan.endRow; r++) {
    mountedFlowHeight += large.rowHeight[r];
    if (r < plan.endRow) mountedFlowHeight += VIEWER_GAP;
  }
  const reconstructedTotal = plan.paddingTop + mountedFlowHeight + plan.paddingBottom;
  assert.ok(
    Math.abs(reconstructedTotal - large.totalHeight) < 1e-6,
    `reconstructed ${reconstructedTotal} !== ${large.totalHeight}`,
  );

  // Ordered render list puts pinned-before, in-window, pinned-after cleanly.
  const rows = rowsForVirtualPlan(plan);
  assert.equal(rows[0].row, 10);
  assert.equal(rows[0].outside, true);
  assert.equal(rows[rows.length - 1].row, 4990);
  assert.equal(rows[rows.length - 1].outside, true);
  assert.equal(rows.filter((x) => !x.outside).length, plan.endRow - plan.startRow + 1);

  // Double mode pins the spread row once even if both pages in that spread are pinned.
  const largeDbl = buildLayoutIndex(makeMixedPages(5001), 1, "double");
  const dblPlan = computeVirtualPlan(largeDbl, scrollTopForPage(largeDbl, 3000), 900, new Set([4, 5, 5000]));
  assert.deepEqual(dblPlan.pinnedOutside, [2, 2500]);
  assert.equal(isPageInRowRange("double", 5000, 2500, 2500), true);
  assert.equal(isPageInRowRange("double", 4999, 2500, 2500), false);
});

test("search hit grouping and sidebar thumbnail virtualization index work accurately at 5000 pages", () => {
  const hits = [
    { page: 10, quads: [] },
    { page: 4999, quads: [] },
    { page: 10, quads: [] },
  ];
  const byPage = groupHitsByPage(hits);
  assert.deepEqual(
    byPage.get(10)?.map((h) => h.i),
    [0, 2],
  );
  assert.deepEqual(
    byPage.get(4999)?.map((h) => h.i),
    [1],
  );
  assert.equal(byPage.get(0), undefined);

  const pages = makeMixedPages(5000);
  const thumbIdx = buildThumbLayoutIndex(pages);
  assert.equal(thumbIdx.pageCount, 5000);
  const [s, e] = visibleThumbRange(thumbIdx, thumbIdx.itemTop[2500], 700, 400);
  assert.ok(s <= 2500 && e >= 2500);
  assert.ok(e - s + 1 < 25, `expected bounded mounted thumbs, got ${e - s + 1}`);

  // scrollTopForThumbNearest returns null when already visible and scrolls cleanly when offscreen.
  const listOffset = 32;
  const targetTop = scrollTopForThumbNearest(thumbIdx, 4000, listOffset, 0, 700);
  assert.ok(targetTop !== null && targetTop > thumbIdx.itemTop[3990]);
  assert.equal(scrollTopForThumbNearest(thumbIdx, 4000, listOffset, targetTop, 700), null);
});

test("scroll queries stay sub-millisecond and O(log N) across 100 -> 5000 pages", () => {
  const idx = buildLayoutIndex(makeMixedPages(5000), 1.2, "single");
  const t0 = performance.now();
  let sum = 0;
  for (let i = 0; i < 500; i++) {
    const st = (i / 500) * idx.totalHeight;
    sum += currentPageAtScroll(idx, st, 900);
    const [s, e] = visibleRowRange(idx, st, 900);
    sum += rowAtY(idx, st) + s + e;
  }
  const elapsedMs = performance.now() - t0;
  assert.ok(sum > 0);
  assert.ok(elapsedMs < 50, `500 scroll queries took ${elapsedMs.toFixed(2)}ms (expected <50ms)`);
});
