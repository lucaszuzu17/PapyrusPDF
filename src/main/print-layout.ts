// The HTML page a print job is printed from: one `.sheet` per printed sheet, all of the job's one paper size.
// Pure: no Electron import, so the tests call it directly (test/print-layout.test.ts).
import type { PrintSheetInfo } from "../shared/engine-actions.ts";
import {
  computeBookletSpreads,
  computeScalePct,
  computeTileGrid,
  multipleGrid,
  type PrintJobOptions,
  resolvePaperMm,
} from "../shared/print-types.ts";

/** The one physical paper of a print job, in millimetres. */
export interface JobPaper {
  w: number;
  h: number;
  landscape: boolean;
}

export interface PrintLayout {
  html: string;
  /** For the print call, with `pageSizeMicrons`: the job paper's orientation. */
  landscape: boolean;
  /** The job paper standing upright (width <= height), in microns. */
  pageSizeMicrons: { width: number; height: number };
}

/** What the name of a print's temporary folder starts with. */
export const PRINT_FOLDER_PREFIX = "papyrus-print-";
/** The same up to 1.0.2: a print cut short by the upgrade is cleaned too. */
const LEGACY_PRINT_FOLDER_PREFIX = "papiro-print-";

/** Is `name`, in the temporary folder, what is left of a print? */
export const isPrintFolder = (name: string): boolean =>
  name.startsWith(PRINT_FOLDER_PREFIX) || name.startsWith(LEGACY_PRINT_FOLDER_PREFIX);

/** Space the printer may leave blank around each tile of a poster. */
const POSTER_MARGIN_MM = 6;
const CENTRED = "align-items:center;justify-content:center;";
const TOP_LEFT = "align-items:flex-start;justify-content:flex-start;";

const sizeCss = (w: number, h: number): string => `width:${w.toFixed(2)}mm;height:${h.toFixed(2)}mm;`;
/** The same paper once written to the page, which rounds to a hundredth of a millimetre. */
const samePaper = (a: JobPaper, b: JobPaper): boolean => sizeCss(a.w, a.h) === sizeCss(b.w, b.h);

/** The paper a page is laid out on: its own in the "scale" and "poster" modes, the first page's in the others. */
function paperOf(sheet: PrintSheetInfo | undefined, opts: PrintJobOptions): JobPaper {
  const booklet = opts.handling === "booklet";
  return resolvePaperMm(
    opts.paperSize,
    booklet ? "landscape" : opts.orientation,
    booklet ? false : opts.autoRotate,
    sheet?.wMm ?? 210,
    sheet?.hMm ?? 297,
    opts.handling === "scale" && opts.choosePaperByPdfSize,
  );
}

/**
 * The paper of the whole job. The print call takes one paper size and one orientation, so a job whose pages
 * ask for different ones (R7) gets a paper that holds the largest of them: portrait, unless every page is
 * landscape. Pages of the other orientation are turned onto it (see `sheetHtml`).
 */
function jobPaperOf(sheets: PrintSheetInfo[], opts: PrintJobOptions): JobPaper {
  const first = paperOf(sheets[0], opts);
  if (opts.handling !== "scale" && opts.handling !== "poster") return first;
  const papers = sheets.map((s) => paperOf(s, opts));
  if (papers.every((p) => samePaper(p, first))) return first;
  const short = Math.max(...papers.map((p) => Math.min(p.w, p.h)));
  const long = Math.max(...papers.map((p) => Math.max(p.w, p.h)));
  return papers.every((p) => p.landscape)
    ? { w: long, h: short, landscape: true }
    : { w: short, h: long, landscape: false };
}

/**
 * One printed sheet: `content` laid out on the page's own `paper`, put on the job paper. A paper of the other
 * orientation is turned a quarter clockwise, the same way as the quick print path (`printSvg` in core.ts), and
 * a smaller one is centred, or placed at the top left when `centred` is false.
 */
function sheetHtml(paper: JobPaper, job: JobPaper, align: string, centred: boolean, content: string): string {
  if (samePaper(paper, job)) return `<div class="sheet" style="${sizeCss(paper.w, paper.h)}${align}">${content}</div>`;
  const turned = paper.landscape !== job.landscape;
  const [w, h] = turned ? [paper.h, paper.w] : [paper.w, paper.h];
  // Turned about its top left corner, the paper lies to the left of it: moved back by its new width.
  const x = (centred ? (job.w - w) / 2 : 0) + (turned ? w : 0);
  const y = centred ? (job.h - h) / 2 : 0;
  const transform = `translate(${x.toFixed(2)}mm,${y.toFixed(2)}mm)${turned ? " rotate(90deg)" : ""}`;
  return (
    `<div class="sheet" style="${sizeCss(job.w, job.h)}">` +
    `<div style="position:absolute;left:0;top:0;${sizeCss(paper.w, paper.h)}display:flex;overflow:hidden;` +
    `transform-origin:0 0;transform:${transform};${align}">${content}</div></div>`
  );
}

export function buildPrintHtml(sheets: PrintSheetInfo[], opts: PrintJobOptions): PrintLayout {
  const grayCss = opts.grayscale ? "filter: grayscale(1);" : "";
  const borderCss = opts.showBorder ? "outline: 0.35mm solid #333;" : "";
  const job = jobPaperOf(sheets, opts);

  const blocks: string[] = [];

  if (opts.handling === "scale") {
    for (const s of sheets) {
      const paper = paperOf(s, opts);
      const pct = computeScalePct(s.wMm, s.hMm, paper.w, paper.h, opts.scaleMode, opts.customScale, 5);
      const drawW = (s.wMm * pct) / 100;
      const drawH = (s.hMm * pct) / 100;
      const image = `<img src="${s.name}" style="${sizeCss(drawW, drawH)}${grayCss}${borderCss}">`;
      blocks.push(sheetHtml(paper, job, opts.autoCenter ? CENTRED : TOP_LEFT, opts.autoCenter, image));
    }
  } else if (opts.handling === "poster") {
    for (const s of sheets) {
      const paper = paperOf(s, opts);
      const grid = computeTileGrid(
        s.wMm,
        s.hMm,
        paper.w,
        paper.h,
        opts.tileScale,
        opts.tileOverlapMm,
        POSTER_MARGIN_MM,
      );
      const marks = opts.tileCutMarks
        ? `<div class="cut tl"></div><div class="cut tr"></div><div class="cut bl"></div><div class="cut br"></div>`
        : "";
      for (let r = 0; r < grid.rows; r++) {
        for (let c = 0; c < grid.cols; c++) {
          const offX = c * grid.stepX;
          const offY = r * grid.stepY;
          const tile =
            `<div class="tile-clip" style="${sizeCss(grid.tileW, grid.tileH)}">` +
            `<img src="${s.name}" style="position:absolute;left:${(-offX).toFixed(2)}mm;top:${(-offY).toFixed(2)}mm;${sizeCss(grid.scaledW, grid.scaledH)}max-width:none;max-height:none;${grayCss}">` +
            `${marks}</div>`;
          blocks.push(sheetHtml(paper, job, CENTRED, true, tile));
        }
      }
    }
  } else if (opts.handling === "multiple") {
    const { cols, rows } = multipleGrid(opts.pagesPerSheet, job.landscape);
    const per = cols * rows;
    const cellBorder = opts.multipleBorder || opts.showBorder ? "border:0.25mm solid #666;" : "";
    for (let start = 0; start < sheets.length; start += per) {
      const chunk = sheets.slice(start, start + per);
      const ordered: (PrintSheetInfo | null)[] = Array(per).fill(null);
      chunk.forEach((item, idx) => {
        if (opts.multipleOrder === "horizontal") ordered[idx] = item;
        else if (opts.multipleOrder === "horizontalRev") {
          const row = Math.floor(idx / cols),
            col = cols - 1 - (idx % cols);
          ordered[row * cols + col] = item;
        } else {
          const col = Math.floor(idx / rows),
            row = idx % rows;
          ordered[row * cols + col] = item;
        }
      });
      const cells = ordered
        .map(
          (item) =>
            `<div class="nup-cell" style="${cellBorder}">${item ? `<img src="${item.name}" style="max-width:100%;max-height:100%;object-fit:contain;${grayCss}">` : ""}</div>`,
        )
        .join("");
      blocks.push(
        `<div class="sheet nup-sheet" style="${sizeCss(job.w, job.h)}grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr);">${cells}</div>`,
      );
    }
  } else {
    // Booklet (2 pages per sheet in landscape)
    const map = new Map<number, PrintSheetInfo>();
    for (const s of sheets) map.set(s.pageIndex, s);
    const spreads = computeBookletSpreads(
      sheets.map((s) => s.pageIndex),
      opts.bookletBinding,
      opts.bookletSubset,
    );
    const cellBorder = opts.showBorder ? "border:0.25mm solid #666;" : "";
    for (const [lIdx, rIdx] of spreads) {
      const l = lIdx !== null ? map.get(lIdx) : undefined;
      const r = rIdx !== null ? map.get(rIdx) : undefined;
      blocks.push(
        `<div class="sheet nup-sheet" style="${sizeCss(job.w, job.h)}grid-template-columns:1fr 1fr;grid-template-rows:1fr;">` +
          `<div class="nup-cell" style="${cellBorder}">${l ? `<img src="${l.name}" style="max-width:100%;max-height:100%;object-fit:contain;${grayCss}">` : ""}</div>` +
          `<div class="nup-cell" style="${cellBorder}">${r ? `<img src="${r.name}" style="max-width:100%;max-height:100%;object-fit:contain;${grayCss}">` : ""}</div>` +
          `</div>`,
      );
    }
  }

  const pageRule = `@page { size: ${job.w.toFixed(2)}mm ${job.h.toFixed(2)}mm; margin: 0; }`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>PapyrusPDF</title><style>
${pageRule}
html, body { margin: 0; padding: 0; background: #fff; }
.sheet { position: relative; display: flex; overflow: hidden; box-sizing: border-box; break-after: page; break-inside: avoid; }
.sheet:last-child { break-after: auto; }
.sheet img { display: block; flex: none; }
.tile-clip { position: relative; overflow: hidden; box-sizing: border-box; }
.cut { position: absolute; width: 4mm; height: 4mm; pointer-events: none; }
.cut.tl { left: 0; top: 0; border-left: 0.3mm solid #111; border-top: 0.3mm solid #111; }
.cut.tr { right: 0; top: 0; border-right: 0.3mm solid #111; border-top: 0.3mm solid #111; }
.cut.bl { left: 0; bottom: 0; border-left: 0.3mm solid #111; border-bottom: 0.3mm solid #111; }
.cut.br { right: 0; bottom: 0; border-right: 0.3mm solid #111; border-bottom: 0.3mm solid #111; }
.nup-sheet { display: grid; gap: 3mm; padding: 5mm; }
.nup-cell { display: flex; align-items: center; justify-content: center; overflow: hidden; box-sizing: border-box; min-width: 0; min-height: 0; }
</style></head><body>${blocks.join("")}</body></html>`;
  return {
    html,
    landscape: job.landscape,
    pageSizeMicrons: {
      width: Math.round(Math.min(job.w, job.h) * 1000),
      height: Math.round(Math.max(job.w, job.h) * 1000),
    },
  };
}
