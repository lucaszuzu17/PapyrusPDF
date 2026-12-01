import { readdirSync, rmSync, statSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, BrowserWindow, ipcMain } from "electron";
import type { PrintSheetInfo } from "../shared/engine-actions.ts";
import { type PrintJobOptions, resolvePrintPages } from "../shared/print-types.ts";
import { callEngine } from "./engine-thread.ts";
import { state, testHook } from "./main-state.ts";
import { buildPrintHtml, isPrintFolder, PRINT_FOLDER_PREFIX } from "./print-layout.ts";

// --- printing ---
// The pages become vector SVG (or PNG when asked for / in huge scans) in a hidden window.
// Supports the Foxit-style dialog (scale, side-by-side poster, several pages per sheet, booklet,
// two sides, grey scale, range, subset, reverse order and direct choice of the printer).
const printDirs = new Set<string>(); // temporary folders of the prints in progress

export function registerPrintChannel(): void {
  ipcMain.handle("print", async (_e, doc: number, optsOrPages?: number[] | PrintJobOptions) => {
    const dir = await mkdtemp(join(tmpdir(), PRINT_FOLDER_PREFIX));
    printDirs.add(dir);
    let pw: BrowserWindow | null = null;
    try {
      const isRich = !!optsOrPages && !Array.isArray(optsOrPages);
      const info = (await callEngine("info", [], doc)) as { pageCount: number };

      if (!isRich) {
        // Legacy / E2E path (optional array of pages → native dialog or testHook.answers.printTo)
        const pages = optsOrPages as number[] | undefined;
        const total = pages?.length ?? info.pageCount;
        const dpi = total > 80 ? 150 : 200;
        const sheets = (await callEngine("printFiles", [dir, dpi, pages], doc)) as PrintSheetInfo[];
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>PapyrusPDF</title><style>
html, body { height: 100%; margin: 0; padding: 0; background: #fff; }
.p { height: 100%; width: 100%; display: flex; align-items: center; justify-content: center; overflow: hidden; break-after: page; break-inside: avoid; }
.p:last-child { break-after: auto; }
img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }
</style></head><body>${sheets
          .map(
            (s) =>
              `<div class="p"><img src="${s.name}" style="width:${s.w.toFixed(3)}in;height:${s.h.toFixed(3)}in"></div>`,
          )
          .join("")}</body></html>`;
        await writeFile(join(dir, "index.html"), html);
        pw = new BrowserWindow({
          show: false,
          parent: state.win ?? undefined,
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
        });
        await pw.loadFile(join(dir, "index.html"));
        if (__E2E_BUILD__ && testHook?.answers.printTo) {
          const m = 0.2;
          const pdf = await pw.webContents.printToPDF({
            pageSize: "A4",
            printBackground: true,
            margins: { top: m, bottom: m, left: m, right: m },
          });
          await writeFile(testHook.answers.printTo, pdf);
          return { ok: true, pages: sheets.length };
        }
        const r = await new Promise<{ ok: boolean; reason?: string }>((done) =>
          pw!.webContents.print(
            { silent: false, printBackground: true, margins: { marginType: "printableArea" } },
            (ok, reason) => done({ ok, reason }),
          ),
        );
        return { ...r, pages: sheets.length };
      }

      // Full path of the Foxit-style print dialog
      const opts = optsOrPages as PrintJobOptions;
      const pages = resolvePrintPages(opts, info.pageCount);
      if (!pages.length) return { ok: false, reason: "no-pages", pages: 0 };
      const dpi = opts.printAsImage ? (pages.length > 60 ? 200 : 300) : pages.length > 80 ? 150 : 200;
      const sheets = (await callEngine(
        "printFiles",
        [
          dir,
          dpi,
          pages,
          {
            forceImage: opts.printAsImage,
            autoRotate: false,
            includeAnnots: opts.printWhat !== "docOnly",
            grayscale: opts.grayscale,
          },
        ],
        doc,
      )) as PrintSheetInfo[];

      const { html, landscape, pageSizeMicrons } = buildPrintHtml(sheets, opts);
      await writeFile(join(dir, "index.html"), html);
      pw = new BrowserWindow({
        show: false,
        parent: state.win ?? undefined,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      await pw.loadFile(join(dir, "index.html"));

      if (__E2E_BUILD__ && testHook?.answers.printTo) {
        const pdf = await pw.webContents.printToPDF({
          // the job paper, as in the print call below, here in inches
          pageSize: { width: pageSizeMicrons.width / 25_400, height: pageSizeMicrons.height / 25_400 },
          landscape,
          printBackground: true,
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
        });
        await writeFile(testHook.answers.printTo, pdf);
        return { ok: true, pages: sheets.length };
      }

      const duplexMode = opts.duplex ? (opts.duplexEdge === "short" ? "shortEdge" : "longEdge") : "simplex";
      const r = await new Promise<{ ok: boolean; reason?: string }>((done) =>
        pw!.webContents.print(
          {
            silent: !opts.systemDialog,
            deviceName: opts.printer || undefined,
            copies: Math.max(1, Math.min(99, Math.round(opts.copies || 1))),
            collate: !!opts.collate,
            color: !opts.grayscale,
            duplexMode,
            landscape,
            pageSize: pageSizeMicrons,
            printBackground: true,
            margins: { marginType: "none" },
          },
          (ok, reason) => done({ ok, reason }),
        ),
      );
      return { ...r, pages: sheets.length };
    } finally {
      if (pw && !pw.isDestroyed()) pw.destroy();
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
      printDirs.delete(dir);
    }
  });
  app.on("will-quit", () => {
    for (const d of printDirs) {
      try {
        rmSync(d, { recursive: true, force: true });
      } catch {
        /* left to the clean-up of the next start */
      }
    }
  });
}

/** Removes leftovers of earlier prints (if the app closed before the clean-up). */
export function cleanPrintLeftovers(): void {
  try {
    for (const name of readdirSync(tmpdir())) {
      if (!isPrintFolder(name)) continue;
      const p = join(tmpdir(), name);
      if (Date.now() - statSync(p).mtimeMs > 3_600_000) rmSync(p, { recursive: true, force: true });
    }
  } catch {
    /* temporary folder unavailable: nothing to clean */
  }
}
