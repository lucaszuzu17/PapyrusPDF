// Pre-allocation resource limit tests (H3): reject oversized Pixmap dimensions/area before WASM OOM
// while ensuring legitimate high-DPI printing, exporting and viewing succeed.
// node --test test/resource-limits.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import {
  assertPageRenderBudget,
  assertPixmapBudget,
  checkPixmapBudget,
  MAX_DPI,
  MAX_PIXMAP_DIM,
  MAX_RASTERIZE_DPI,
  OCR_MAX_PIXELS,
  RENDER_MAX_PIXELS,
} from "../src/engine/render-limits.ts";
import { sample } from "./fixtures.ts";

/** Builds a minimal 1-page PDF with custom page dimensions in points. */
function pdfWithPageSize(widthPt: number, heightPt: number): Uint8Array {
  const doc = new mupdf.PDFDocument();
  try {
    doc.insertPage(-1, doc.addPage([0, 0, widthPt, heightPt], 0, {}, ""));
    const buf = doc.saveToBuffer("");
    try {
      return new Uint8Array(buf.asUint8Array());
    } finally {
      buf.destroy();
    }
  } finally {
    doc.destroy();
  }
}

test("H3: pure budget checks accept legitimate high-DPI A4/A3/Letter sizes and reject extreme ones", () => {
  // 600 DPI A4 (~4960 x 7016 = 34.8 MP) -> allowed
  assert.doesNotThrow(() =>
    assertPageRenderBudget([0, 0, 595, 842], 600 / 72, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, "en"),
  );
  // 600 DPI A3 (~7017 x 9925 = 69.6 MP) -> allowed
  assert.doesNotThrow(() =>
    assertPageRenderBudget([0, 0, 842, 1191], 600 / 72, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, "en"),
  );
  // 300 DPI A3 (~3509 x 4963 = 17.4 MP) -> allowed for both render and OCR
  assert.doesNotThrow(() => assertPageRenderBudget([0, 0, 842, 1191], 300 / 72, OCR_MAX_PIXELS, MAX_PIXMAP_DIM, "en"));
  // 6x zoom * 2x DPR (scale 12) on A4 (~7140 x 10104 = 72.1 MP) -> allowed
  assert.doesNotThrow(() => assertPageRenderBudget([0, 0, 595, 842], 12, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, "en"));

  // Single-axis limit exceeded
  const wide = checkPixmapBudget(MAX_PIXMAP_DIM + 1, 100, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM);
  assert.equal(wide.ok, false);
  if (!wide.ok) assert.equal(wide.reason, "dim");

  // Pixel area limit exceeded (10000 x 10000 = 100 MP > 80 MP)
  const huge = checkPixmapBudget(10_000, 10_000, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM);
  assert.equal(huge.ok, false);
  if (!huge.ok) assert.equal(huge.reason, "pixels");

  // Invalid inputs rejected
  for (const [w, h] of [
    [0, 100],
    [-10, 100],
    [Number.NaN, 100],
    [Number.POSITIVE_INFINITY, 100],
  ]) {
    const res = checkPixmapBudget(w, h, RENDER_MAX_PIXELS);
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, "invalid");
  }

  // Localized error messages in en, pt and es
  assert.throws(() => assertPixmapBudget(20_000, 20_000, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, "en"), /not valid/);
  assert.throws(() => assertPixmapBudget(20_000, 20_000, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, "pt"), /não são válidos/);
  assert.throws(() => assertPixmapBudget(20_000, 20_000, RENDER_MAX_PIXELS, MAX_PIXMAP_DIM, "es"), /no son válidos/);
});

test("H3: engine rejects oversized MediaBox and extreme DPI before allocating Pixmap", () => {
  // 14400 x 14400 pt = 200 x 200 inches; at 300 DPI that would be 60,000 x 60,000 px (~10.8 GB RGB)!
  const giant = pdfWithPageSize(14_400, 14_400);
  const e = new PdfEngine({ lang: "en" });
  try {
    e.open(giant, "giant");
    assert.throws(() => e.pageImage(0, 300, "png"), /not valid/);
    assert.throws(() => e.printImage(0, 300), /not valid/);
    assert.throws(() => e.rasterize(150), /not valid/);
    assert.throws(
      () =>
        e.exportProtected({
          imageOnly: 150,
          permissions: { print: true, copy: false, edit: false, annotate: false },
        }),
      /not valid/,
    );
  } finally {
    e.close();
  }

  // Standard A4 rejects out-of-range DPI
  const normal = new PdfEngine({ lang: "en" });
  try {
    normal.open(sample(1), "normal");
    assert.throws(() => normal.pageImage(0, MAX_DPI + 1, "png"), /not valid/);
    assert.throws(() => normal.printImage(0, MAX_DPI + 1), /not valid/);
    assert.throws(() => normal.rasterize(MAX_RASTERIZE_DPI + 1), /not valid/);
    assert.throws(
      () =>
        normal.exportProtected({
          imageOnly: -5,
          permissions: { print: true, copy: true, edit: true, annotate: true },
        }),
      /not valid/,
    );
    assert.throws(
      () =>
        normal.exportProtected({
          imageOnly: MAX_RASTERIZE_DPI + 1,
          permissions: { print: true, copy: true, edit: true, annotate: true },
        }),
      /not valid/,
    );
  } finally {
    normal.close();
  }
});

test("H3: legitimate high-DPI printing and image export still succeed on A4", () => {
  const e = new PdfEngine({ lang: "en" });
  try {
    e.open(sample(1), "a4");
    const png300 = e.pageImage(0, 300, "png");
    assert.equal(Buffer.from(png300.subarray(1, 4)).toString("ascii"), "PNG");

    const jpg600 = e.pageImage(0, 600, "jpg");
    assert.equal(jpg600[0], 0xff);
    assert.equal(jpg600[1], 0xd8);

    const print300 = e.printImage(0, 300);
    assert.equal(Buffer.from(print300.subarray(1, 4)).toString("ascii"), "PNG");

    const rast = e.rasterize(200);
    assert.ok(rast.length > 1000);
  } finally {
    e.close();
  }
});
