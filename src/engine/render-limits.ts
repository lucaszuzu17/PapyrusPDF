// Pre-allocation pixel and dimension budgets for raster operations (H3).
// Checks page dimensions and scale BEFORE allocating a MuPDF Pixmap so oversized PDFs
// or abusive scale/DPI values fail cleanly instead of crashing the worker thread with WASM OOM.
import { translate, type UiLang } from "../shared/i18n.ts";

/** Maximum pixel count for viewing, image export and printing (fits 600 DPI A3 = 69.6 MP and 6x * 2x DPR A4 = 72.1 MP). */
export const RENDER_MAX_PIXELS = 80_000_000;
/** Maximum pixel count for OCR, which allocates multiple full-page intermediate buffers. */
export const OCR_MAX_PIXELS = 40_000_000;
/** Maximum single-axis pixel dimension for any raster buffer. */
export const MAX_PIXMAP_DIM = 16_384;
/** Upper bound on render zoom scale accepted from callers. */
export const MAX_RENDER_SCALE = 32;
/** Upper bound on DPI for image export, OCR and print image rendering. */
export const MAX_DPI = 1200;
/** Upper bound on DPI for rasterized/image-only protected exports. */
export const MAX_RASTERIZE_DPI = 600;

export type PixmapBudgetResult =
  | { ok: true; width: number; height: number; pixels: number }
  | {
      ok: false;
      reason: "invalid" | "dim" | "pixels";
      width: number;
      height: number;
      pixels: number;
      maxDim: number;
      maxPixels: number;
    };

/** Pure check of pixel dimensions against single-axis and total-area budgets. */
export function checkPixmapBudget(
  width: number,
  height: number,
  maxPixels: number,
  maxDim = MAX_PIXMAP_DIM,
): PixmapBudgetResult {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(maxPixels) ||
    !Number.isFinite(maxDim) ||
    width <= 0 ||
    height <= 0 ||
    maxPixels <= 0 ||
    maxDim <= 0
  ) {
    return { ok: false, reason: "invalid", width, height, pixels: 0, maxDim, maxPixels };
  }
  const w = Math.ceil(width);
  const h = Math.ceil(height);
  const pixels = w * h;
  if (w > maxDim || h > maxDim) {
    return { ok: false, reason: "dim", width: w, height: h, pixels, maxDim, maxPixels };
  }
  if (!Number.isFinite(pixels) || pixels > maxPixels) {
    return { ok: false, reason: "pixels", width: w, height: h, pixels, maxDim, maxPixels };
  }
  return { ok: true, width: w, height: h, pixels };
}

/**
 * Throws a localized error if a `width x height` Pixmap exceeds `maxDim` or `maxPixels`.
 * Uses `translate()` so every error stays localized per `test/engine-language.test.ts`.
 */
export function assertPixmapBudget(
  width: number,
  height: number,
  maxPixels: number,
  maxDim = MAX_PIXMAP_DIM,
  lang: UiLang = "pt",
): void {
  const checked = checkPixmapBudget(width, height, maxPixels, maxDim);
  if (checked.ok) return;
  const base = translate(lang, "main.engineBadArguments");
  const msg =
    checked.reason === "invalid"
      ? base
      : `${base} (${checked.width}×${checked.height} px, max ${checked.maxDim} px / ${Math.round(checked.maxPixels / 1_000_000)} MP)`;
  throw new Error(msg);
}

/** Computes target raster pixel dimensions from a page bounds rect `[x0, y0, x1, y1]` and `scale`, then checks budget. */
export function assertPageRenderBudget(
  bounds: readonly [number, number, number, number],
  scale: number,
  maxPixels: number,
  maxDim = MAX_PIXMAP_DIM,
  lang: UiLang = "pt",
): void {
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error(translate(lang, "main.engineBadArguments"));
  }
  const w = Math.ceil(Math.abs(bounds[2] - bounds[0]) * scale);
  const h = Math.ceil(Math.abs(bounds[3] - bounds[1]) * scale);
  assertPixmapBudget(w, h, maxPixels, maxDim, lang);
}
