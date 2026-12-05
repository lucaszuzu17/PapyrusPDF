import { useEffect, useMemo, useState } from "react";
import { formatDecimal } from "../../../shared/i18n.ts";
import {
  computeBookletSpreads,
  computeScalePct,
  computeTileGrid,
  multipleGrid,
  type PrintJobOptions,
  PT_TO_MM,
  resolvePaperMm,
  resolvePrintPages,
} from "../../../shared/print-types.ts";
import type { useApp } from "../state.tsx";

/** The pages, the paper and the sheet that the live preview shows for the print options. */
export function usePrintPreview(app: ReturnType<typeof useApp>, opts: PrintJobOptions) {
  const doc = app.doc!;
  const total = doc.info.pageCount;
  const [previewIdx, setPreviewIdx] = useState(0);

  // Pages really selected
  const pages = useMemo(() => resolvePrintPages(opts, total), [opts, total]);

  // Number of preview sheets (depends on the mode: pages, N-up sheets or booklet pairs)
  const bookletSpreads = useMemo(
    () => (opts.handling === "booklet" ? computeBookletSpreads(pages, opts.bookletBinding, opts.bookletSubset) : []),
    [opts.handling, opts.bookletBinding, opts.bookletSubset, pages],
  );

  const firstPageInfo = doc.info.pages[pages[0] ?? app.page] ?? doc.info.pages[0];
  const firstDocWmm = (firstPageInfo?.width ?? 595) * PT_TO_MM;
  const firstDocHmm = (firstPageInfo?.height ?? 842) * PT_TO_MM;

  const firstPaper = useMemo(
    () =>
      resolvePaperMm(
        opts.paperSize,
        opts.handling === "booklet" ? "landscape" : opts.orientation,
        opts.handling === "booklet" ? false : opts.autoRotate,
        firstDocWmm,
        firstDocHmm,
        opts.handling === "scale" && opts.choosePaperByPdfSize,
      ),
    [
      opts.paperSize,
      opts.handling,
      opts.orientation,
      opts.autoRotate,
      opts.choosePaperByPdfSize,
      firstDocWmm,
      firstDocHmm,
    ],
  );

  const nupLayout = useMemo(() => {
    const g = multipleGrid(opts.pagesPerSheet, firstPaper.landscape);
    return { ...g, per: g.cols * g.rows };
  }, [opts.pagesPerSheet, firstPaper.landscape]);

  const previewCount = useMemo(() => {
    if (!pages.length) return 0;
    if (opts.handling === "multiple") return Math.ceil(pages.length / nupLayout.per);
    if (opts.handling === "booklet") return bookletSpreads.length;
    return pages.length;
  }, [pages.length, opts.handling, nupLayout.per, bookletSpreads.length]);

  useEffect(() => {
    setPreviewIdx((i) => Math.max(0, Math.min(i, Math.max(0, previewCount - 1))));
  }, [previewCount]);

  // Page or set of pages shown in the current preview
  const curPageIdx =
    opts.handling === "scale" || opts.handling === "poster"
      ? (pages[previewIdx] ?? pages[0] ?? app.page)
      : (pages[0] ?? app.page);
  const curPageInfo = doc.info.pages[curPageIdx] ?? doc.info.pages[0];
  const curDocWmm = (curPageInfo?.width ?? 595) * PT_TO_MM;
  const curDocHmm = (curPageInfo?.height ?? 842) * PT_TO_MM;

  const curPaper = useMemo(
    () =>
      resolvePaperMm(
        opts.paperSize,
        opts.handling === "booklet" ? "landscape" : opts.orientation,
        opts.handling === "booklet" ? false : opts.autoRotate,
        curDocWmm,
        curDocHmm,
        opts.handling === "scale" && opts.choosePaperByPdfSize,
      ),
    [opts.paperSize, opts.handling, opts.orientation, opts.autoRotate, opts.choosePaperByPdfSize, curDocWmm, curDocHmm],
  );

  const effectiveZoom = useMemo(() => {
    if (opts.handling === "poster") return Math.max(10, Math.min(400, opts.tileScale || 100));
    if (opts.handling === "multiple") {
      const cellW = (curPaper.w - 10 - (nupLayout.cols - 1) * 3) / nupLayout.cols;
      const cellH = (curPaper.h - 10 - (nupLayout.rows - 1) * 3) / nupLayout.rows;
      return Math.min(cellW / curDocWmm, cellH / curDocHmm) * 100;
    }
    if (opts.handling === "booklet") {
      const cellW = (curPaper.w - 13) / 2;
      const cellH = curPaper.h - 10;
      return Math.min(cellW / curDocWmm, cellH / curDocHmm) * 100;
    }
    return computeScalePct(curDocWmm, curDocHmm, curPaper.w, curPaper.h, opts.scaleMode, opts.customScale, 5);
  }, [opts.handling, opts.tileScale, opts.scaleMode, opts.customScale, curDocWmm, curDocHmm, curPaper, nupLayout]);

  const tileGrid = useMemo(
    () =>
      opts.handling === "poster"
        ? computeTileGrid(curDocWmm, curDocHmm, curPaper.w, curPaper.h, opts.tileScale, opts.tileOverlapMm, 6)
        : null,
    [opts.handling, curDocWmm, curDocHmm, curPaper, opts.tileScale, opts.tileOverlapMm],
  );

  // Which pages must be rendered for the current preview
  const previewPagesNeeded = useMemo(() => {
    if (!pages.length) return [] as (number | null)[];
    if (opts.handling === "scale" || opts.handling === "poster") return [pages[previewIdx] ?? pages[0]];
    if (opts.handling === "booklet") {
      const sp = bookletSpreads[previewIdx] ?? [null, null];
      return [sp[0], sp[1]];
    }
    const start = previewIdx * nupLayout.per;
    const chunk = pages.slice(start, start + nupLayout.per);
    const ordered: (number | null)[] = Array(nupLayout.per).fill(null);
    chunk.forEach((p, idx) => {
      if (opts.multipleOrder === "horizontal") ordered[idx] = p;
      else if (opts.multipleOrder === "horizontalRev") {
        const row = Math.floor(idx / nupLayout.cols),
          col = nupLayout.cols - 1 - (idx % nupLayout.cols);
        ordered[row * nupLayout.cols + col] = p;
      } else {
        const col = Math.floor(idx / nupLayout.rows),
          row = idx % nupLayout.rows;
        ordered[row * nupLayout.cols + col] = p;
      }
    });
    return ordered;
  }, [pages, opts.handling, opts.multipleOrder, previewIdx, bookletSpreads, nupLayout]);

  const cm = (mm: number) => formatDecimal(mm / 10, 1, app.lang);
  const pctStr = `${formatDecimal(effectiveZoom, 2, app.lang)}%`;

  const paperAspect = curPaper.w / Math.max(1, curPaper.h);
  // Fits comfortably in the 280×290 preview frame
  const maxBoxW = 276,
    maxBoxH = 264;
  const sheetW = paperAspect >= maxBoxW / maxBoxH ? maxBoxW : maxBoxH * paperAspect;
  const sheetH = sheetW / paperAspect;

  const isSheetMode = opts.handling === "multiple" || opts.handling === "booklet";
  return {
    pages,
    nupLayout,
    previewCount,
    previewIdx,
    setPreviewIdx,
    curDocWmm,
    curDocHmm,
    curPaper,
    effectiveZoom,
    tileGrid,
    previewPagesNeeded,
    cm,
    pctStr,
    sheetW,
    sheetH,
    isSheetMode,
  };
}

export type PrintPreviewState = ReturnType<typeof usePrintPreview>;
