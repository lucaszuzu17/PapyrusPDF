// Engine thread: keeps the open documents (one per tab) and answers the interface's calls.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { PdfEngine, type Recognizer } from "../engine/core.ts";
import { createRecognizer, type OcrQuality } from "../engine/ocr-node.ts";
import type { BatchAction, BatchResult, SmartRedactRequest } from "../engine/types.ts";
import { asUiLang, translate, type UiLang } from "../shared/i18n.ts";
import {
  checkEngineCall,
  type EngineActionArgs,
  type EngineActionName,
  type EngineActionResult,
  type EngineCaller,
  type PrintSheetInfo,
  type WorkerActions,
} from "../shared/engine-actions.ts";
import { type OutputPathOptions, resolveOutputPath, safeSuffix } from "./batch-output.ts";
import { findSystemFont } from "./system-fonts.ts";

/** `lang` is the app's language at the moment of the call; it is checked here like the rest of the message. */
type Call = { id: number; doc: number; caller: EngineCaller; lang: unknown; method: string; args: unknown[] };

/** One engine per tab. Tab 0 exists from the start (used before any document is open). */
const engines = new Map<number, PdfEngine>();
const engineFor = (doc: number) => {
  let e = engines.get(doc);
  if (!e) {
    e = new PdfEngine({ fonts: findSystemFont });
    engines.set(doc, e);
  }
  return e;
};

// One recogniser per combination of languages + engine; switching ends the one before.
let ocr: { key: string; recognize: Recognizer; dispose: () => Promise<void> } | null = null;
async function recognizer(langs: string, uiLang: UiLang, quality: OcrQuality = "neural"): Promise<Recognizer> {
  // In the neural mode (PP-OCRv5 Latin), the same model serves PT/EN/ES with no need to reload
  const key = quality === "neural" ? "latin@neural" : `${langs}@${quality}`;
  if (ocr && ocr.key !== key) {
    await ocr.dispose().catch(() => {});
    ocr = null;
  }
  if (!ocr) ocr = { key, ...(await createRecognizer(workerData.ocrCache as string, langs, quality, uiLang)) };
  return ocr.recognize;
}

const progress = (label: string, done: number, total: number) =>
  parentPort!.postMessage({ event: "progress", data: { label, done, total } });

const recovering = new WeakMap<PdfEngine, Promise<void>>();

/** Makes sure Type 3 fonts without /ToUnicode have their text recovered before extracting/searching/exporting. */
async function ensureReadableText(eng: PdfEngine, page?: number): Promise<void> {
  const inflight = recovering.get(eng);
  if (inflight) await inflight;
  if (!eng.hasUnmappedType3(page)) return;
  const job = (async () => {
    const rec = await recognizer("por", eng.language(), "best");
    await eng.recoverType3(rec, page);
  })();
  recovering.set(eng, job);
  try {
    await job;
  } finally {
    if (recovering.get(eng) === job) recovering.delete(eng);
  }
}

/** Where a batch result goes; when no name is free, the error says so in the app's language. */
function batchOutputPath(outDir: string, name: string, opts: OutputPathOptions, lang: UiLang): string {
  try {
    return resolveOutputPath(outDir, name, existsSync, opts);
  } catch (cause) {
    throw new Error(translate(lang, "engine.batchNoFreeName", { name }), { cause });
  }
}

type Handler<N extends EngineActionName> = (
  this: PdfEngine,
  ...args: EngineActionArgs<N>
) => EngineActionResult<N> | Promise<EngineActionResult<N>>;
/** Every worker action (`dispose` is handled with the message itself), plus the engine methods it extends. */
type SpecialHandlers = { [N in Exclude<keyof WorkerActions, "dispose">]: Handler<N> } & {
  [N in Exclude<EngineActionName, keyof WorkerActions>]?: Handler<N>;
};

/** Calls that need more than the engine (OCR, files, progress). `this` is the tab's engine. */
const special: SpecialHandlers = {
  async pageText(index: number) {
    await ensureReadableText(this, index);
    return this.pageText(index);
  },
  async search(needle: string) {
    await ensureReadableText(this);
    return this.search(needle);
  },
  async replaceText(needle: string, replacement: string, opts?: { page?: number; matchCase?: boolean }) {
    await ensureReadableText(this, opts?.page);
    return this.replaceText(needle, replacement, opts);
  },
  async redactByPatterns(req: SmartRedactRequest) {
    await ensureReadableText(this);
    return this.redactByPatterns(req);
  },
  async autoOutline() {
    await ensureReadableText(this);
    return this.autoOutline();
  },
  async commentsSummary() {
    await ensureReadableText(this);
    return this.commentsSummary();
  },
  async saveCommentsSummary(path: string, format: "md" | "csv" | "pdf") {
    await ensureReadableText(this);
    const bytes = this.exportCommentsSummary(format);
    writeFileSync(path, bytes);
    return bytes.length;
  },
  async autoDetectFields(page: number) {
    await ensureReadableText(this, page);
    return this.autoDetectFields(page);
  },
  async ocrPages(pages: number[], dpi = 300, langs = "por", quality: OcrQuality = "neural", cleanup = true) {
    const rec = await recognizer(langs, this.language(), quality);
    let words = 0;
    let deskewed = 0;
    let enhanced = 0;
    let oriented = 0;
    let info = this.info();
    for (let k = 0; k < pages.length; k++) {
      parentPort!.postMessage({ event: "ocr-progress", data: { page: pages[k], done: k, total: pages.length } });
      const r = await this.ocrPage(pages[k], rec, dpi, cleanup);
      words += r.words;
      if (Math.abs(r.deskewDeg) >= 0.25) deskewed++;
      if (r.enhanced) enhanced++;
      if (r.orientedDeg !== 0) oriented++;
      info = r.info;
    }
    parentPort!.postMessage({ event: "ocr-progress", data: { page: -1, done: pages.length, total: pages.length } });
    return { words, deskewed, enhanced, oriented, info };
  },
  scannedPages() {
    const n = this.info().pageCount;
    return Array.from({ length: n }, (_, i) => i).filter((i) => this.needsOcr(i));
  },
  /**
   * Prepares each page for printing: prefers sharp vector SVG (text and lines with no pixelation)
   * and turns to high-resolution PNG for very heavy rasterised pages or when `forceImage` is on.
   */
  printFiles(
    dir: string,
    dpi: number,
    pages?: number[],
    opts?: { forceImage?: boolean; autoRotate?: boolean; includeAnnots?: boolean; grayscale?: boolean },
  ) {
    const info = this.info();
    const list = pages ?? Array.from({ length: info.pageCount }, (_, i) => i);
    const autoRotate = opts?.autoRotate ?? true;
    const includeAnnots = opts?.includeAnnots ?? true;
    const forceImage = !!opts?.forceImage;
    const grayscale = !!opts?.grayscale;
    const out: PrintSheetInfo[] = [];
    list.forEach((index, k) => {
      progress("Preparing to print", k, list.length);
      const p = info.pages[index];
      const rotate = autoRotate && p.width > p.height;
      const effWpt = rotate ? p.height : p.width;
      const effHpt = rotate ? p.width : p.height;
      const wIn = effWpt / 72;
      const hIn = effHpt / 72;
      const svg = forceImage ? null : this.printSvg(index, 8_000_000, { autoRotate, includeAnnots });
      if (svg) {
        const name = `p${String(k + 1).padStart(5, "0")}.svg`;
        writeFileSync(join(dir, name), svg, "utf8");
        out.push({
          name,
          w: wIn,
          h: hIn,
          wMm: (effWpt * 25.4) / 72,
          hMm: (effHpt * 25.4) / 72,
          pageIndex: index,
          vector: true,
        });
      } else {
        const longIn = Math.max(wIn, hIn);
        const eff = Math.min(dpi, 3500 / Math.max(1, longIn));
        const name = `p${String(k + 1).padStart(5, "0")}.png`;
        writeFileSync(join(dir, name), this.printImage(index, eff, { autoRotate, includeAnnots, grayscale }));
        out.push({
          name,
          w: wIn,
          h: hIn,
          wMm: (effWpt * 25.4) / 72,
          hMm: (effHpt * 25.4) / 72,
          pageIndex: index,
          vector: false,
        });
      }
    });
    progress("Preparing to print", list.length, list.length);
    return out;
  },
  /** Writes pages as images to `dir`. Returns the paths written. */
  exportImages(dir: string, base: string, pages: number[], dpi: number, format: "png" | "jpg") {
    const digits = Math.max(3, String(this.info().pageCount).length);
    const out: string[] = [];
    pages.forEach((index, k) => {
      progress("Exporting images", k, pages.length);
      const path = join(dir, `${base}_p${String(index + 1).padStart(digits, "0")}.${format}`);
      writeFileSync(path, this.pageImage(index, dpi, format));
      out.push(path);
    });
    progress("Exporting images", pages.length, pages.length);
    return out;
  },
  /** Converts to Word and writes to `path`. */
  async saveDocx(path: string) {
    await ensureReadableText(this);
    const bytes = this.exportDocx((done, total) => progress("Converting to Word", done, total));
    writeFileSync(path, bytes);
    return bytes.length;
  },
  /** Converts to text (UTF-8 with a BOM, which Notepad recognises) and writes to `path`. */
  async saveText(path: string) {
    await ensureReadableText(this);
    const text = this.exportText();
    writeFileSync(path, `\ufeff${text}`, "utf8");
    return text.length;
  },
  /** Extracts tables/tabular data as CSV (UTF-8 with a BOM and `;`, compatible with Excel pt-BR). */
  async saveCsv(path: string) {
    await ensureReadableText(this);
    const csv = this.exportCsv();
    writeFileSync(path, `\ufeff${csv}`, "utf8");
    return csv.length;
  },
  /**
   * Runs one action or a pipeline of actions as a batch over several PDF files and writes the results to `outDir`.
   * Never overwrites a source or an existing file: a taken name gets `processedSuffix` (translated by the UI).
   */
  async batchProcess(
    paths: string[],
    outDir: string,
    actionOrActions: BatchAction | BatchAction[],
    processedSuffix?: string,
  ): Promise<BatchResult> {
    const actions = Array.isArray(actionOrActions) ? actionOrActions : [actionOrActions];
    if (!actions.length) return { processed: 0, failed: [] };
    const failed: { file: string; error: string }[] = [];
    let processed = 0;
    /** BatchJob.outputNames: the collision-free output path chosen for each source, in order. */
    const outputNames: string[] = [];
    const suffix = safeSuffix(processedSuffix);
    const ocrAction = actions.find((a): a is Extract<BatchAction, { kind: "ocr" }> => a.kind === "ocr");
    const lang = this.language();
    const rec = ocrAction ? await recognizer(ocrAction.langs, lang) : null;
    const batesCounters = new Map<number, number>();
    let batesEnd: number | undefined;

    for (let i = 0; i < paths.length; i++) {
      const p = paths[i];
      const name = basename(p);
      progress(`Batch (${i + 1}/${paths.length}): ${name}`, i, paths.length);
      const eng = new PdfEngine({ fonts: findSystemFont, lang });
      try {
        const bytes = new Uint8Array(readFileSync(p));
        eng.open(bytes, name.replace(/\.pdf$/i, ""));
        if (eng.needsPassword()) throw new Error(translate(lang, "engine.batchProtected"));
        let compressOpt: Extract<BatchAction, { kind: "compress" }> | null = null;
        for (let stepIdx = 0; stepIdx < actions.length; stepIdx++) {
          const action = actions[stepIdx];
          switch (action.kind) {
            case "ocr": {
              const total = eng.info().pageCount;
              for (let pg = 0; pg < total; pg++) {
                if (eng.needsOcr(pg)) await eng.ocrPage(pg, rec!, 300);
              }
              break;
            }
            case "normalize": {
              const total = eng.info().pageCount;
              eng.normalizePageSizes(
                Array.from({ length: total }, (_, k) => k),
                action.target,
              );
              break;
            }
            case "redactPatterns": {
              const r = eng.redactByPatterns({
                patterns: action.patterns,
                customQuery: action.customQuery,
                isRegex: action.isRegex,
                overlayText: action.overlayText,
              });
              if (r.marked > 0) eng.applyAllRedactions();
              break;
            }
            case "sanitize":
              eng.sanitizeMetadata();
              break;
            case "flatten":
              eng.flatten();
              break;
            case "watermark":
              eng.addWatermark({
                text: action.text,
                opacity: action.opacity ?? 0.18,
                angle: action.angle ?? 45,
                color: action.color,
              });
              break;
            case "number":
              eng.addHeaderFooter({ items: [{ pos: action.pos, text: action.fmt }] });
              break;
            case "bates": {
              const start =
                action.continuous !== false ? (batesCounters.get(stepIdx) ?? action.startNumber) : action.startNumber;
              const res = eng.addBatesNumbering({
                prefix: action.prefix,
                suffix: action.suffix,
                startNumber: start,
                digits: action.digits,
                pos: action.pos,
                size: action.size,
              });
              if (action.continuous !== false) {
                batesCounters.set(stepIdx, res.nextNumber);
                batesEnd = res.nextNumber - 1;
              }
              break;
            }
            case "compress":
              compressOpt = action;
              break;
          }
        }
        const outBytes = compressOpt
          ? compressOpt.optimize
            ? eng.exportOptimized(compressOpt.optimize).bytes
            : eng.exportCompressed(compressOpt.level).bytes
          : eng.save();
        const outPath = batchOutputPath(outDir, name, { suffix, taken: outputNames }, lang);
        // "wx": fail instead of overwriting if a file appeared at that path in the meantime
        writeFileSync(outPath, outBytes, { flag: "wx" });
        outputNames.push(outPath);
        processed++;
      } catch (e) {
        failed.push({ file: name, error: e instanceof Error ? e.message : String(e) });
      } finally {
        eng.close();
      }
    }
    progress("Batch finished", paths.length, paths.length);
    return { processed, failed, ...(batesEnd !== undefined ? { batesEnd } : {}) };
  },
};

parentPort!.on("message", async ({ id, doc, caller, lang, method, args }: Call) => {
  try {
    // Only the actions on the allowed list run, with arguments that pass its checks (FR6.5).
    const refused = checkEngineCall(method, args, caller);
    if (refused) {
      parentPort!.postMessage({ id, refused });
      return;
    }
    // closing a tab frees the memory of its document
    if (method === "dispose") {
      engines.get(doc)?.close();
      engines.delete(doc);
      parentPort!.postMessage({ id, result: true });
      return;
    }
    const engine = engineFor(doc);
    engine.setLanguage(asUiLang(lang));
    const source: object = Object.hasOwn(special, method) ? special : engine;
    const fn: unknown = (source as Record<string, unknown>)[method];
    if (typeof fn !== "function") throw new Error(`Missing engine action: ${method}`);
    const result = await fn.apply(engine, args);
    const transfer: ArrayBuffer[] = [];
    const rgba = result ? (result as { rgba?: unknown }).rgba : undefined;
    if (rgba instanceof Uint8ClampedArray) transfer.push(rgba.buffer as ArrayBuffer);
    parentPort!.postMessage({ id, result }, transfer);
  } catch (e) {
    parentPort!.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
});
