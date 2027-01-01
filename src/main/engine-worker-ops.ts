// Heavy and cooperative worker operations (OCR pool pipeline, Type 3 recovery,
// cooperative print/export/scan/search, and atomic batch processing).
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { PdfEngine, type Recognizer } from "../engine/core.ts";
import { type OcrQuality, parseLangs } from "../engine/ocr-node.ts";
import { isOcrCancelled, OcrCancelledError } from "../engine/ocr-paddle.ts";
import type { PreparedOcrPage } from "../engine/topics/ocr-layer.ts";
import type { BatchAction, BatchResult, DocInfo, SmartRedactRequest } from "../engine/types.ts";
import type { PrintSheetInfo } from "../shared/engine-actions.ts";
import { translate, type UiLang } from "../shared/i18n.ts";
import { safeSuffix, writeBatchOutputExclusive } from "./batch-output.ts";
import { createOcrPool, type OcrPool, type OcrPoolRecognition } from "./ocr-pool.ts";
import { findSystemFont } from "./system-fonts.ts";
import type { TaskContext } from "./worker-scheduler.ts";

export interface WorkerRuntime {
  ocrCache: string;
  ocrWorkerPath?: string;
  postEvent: (event: string, data: unknown) => void;
}

export interface ActiveOcrJob {
  jobId: string;
  cancelled: boolean;
}

export interface OcrPagesResult {
  words: number;
  deskewed: number;
  enhanced: number;
  oriented: number;
  info: DocInfo;
  cancelled?: boolean;
}

export function createWorkerOps(runtime: WorkerRuntime) {
  let pool: OcrPool | null = null;
  let jobSeq = 0;
  const activeOcr = new Map<number, ActiveOcrJob>();
  const recovering = new WeakMap<PdfEngine, Promise<void>>();

  const getPool = (): OcrPool => {
    if (!pool) {
      pool = createOcrPool({
        cachePath: runtime.ocrCache,
        resolveWorkerUrl: () =>
          runtime.ocrWorkerPath ? pathToFileURL(runtime.ocrWorkerPath) : new URL("./ocr-worker.ts", import.meta.url),
      });
    }
    return pool;
  };

  const progress = (label: string, done: number, total: number) =>
    runtime.postEvent("progress", { label, done, total });

  const cancelOcrForDoc = (docId: number): boolean => {
    const active = activeOcr.get(docId);
    if (!active) return false;
    active.cancelled = true;
    pool?.cancel(active.jobId);
    return true;
  };

  const disposePool = async (): Promise<void> => {
    for (const active of activeOcr.values()) active.cancelled = true;
    activeOcr.clear();
    if (pool) {
      const p = pool;
      pool = null;
      await p.dispose().catch(() => {});
    }
  };

  /** Makes sure Type 3 fonts without /ToUnicode have their text recovered via isolated `type3` OCR slot. */
  async function ensureReadableText(eng: PdfEngine, taskCtx: TaskContext, page?: number): Promise<void> {
    const inflight = recovering.get(eng);
    if (inflight) await inflight;
    if (!eng.hasUnmappedType3(page)) return;
    const job = (async () => {
      const ocrPool = getPool();
      const jobId = `type3:${++jobSeq}`;
      const uiLang = eng.language();
      const rec: Recognizer = async (png) => {
        const res = await taskCtx.runOffload(() =>
          ocrPool.recognizePng(jobId, png, { lang: "por", quality: "best", uiLang, slot: "type3", exclusive: true }),
        );
        return res.words;
      };
      await eng.recoverType3(rec, page);
    })();
    recovering.set(eng, job);
    try {
      await job;
    } finally {
      if (recovering.get(eng) === job) recovering.delete(eng);
    }
  }

  /** Pipelined multi-page OCR offloaded to `ocr-pool.ts` so active-tab renders remain responsive. */
  async function ocrPages(
    eng: PdfEngine,
    docId: number,
    pages: number[],
    dpi: number,
    langs: string,
    quality: OcrQuality,
    cleanup: boolean,
    taskCtx: TaskContext,
  ): Promise<OcrPagesResult> {
    const uiLang = eng.language();
    // Validate languages upfront before spawning any OCR worker (preserves localized errors).
    parseLangs(langs, uiLang);

    let words = 0;
    let deskewed = 0;
    let enhanced = 0;
    let oriented = 0;
    let info = eng.info();
    if (!pages.length) return { words, deskewed, enhanced, oriented, info };

    const ocrPool = getPool();
    const jobId = `ocr:${docId}:${++jobSeq}`;
    const job: ActiveOcrJob = { jobId, cancelled: false };
    activeOcr.set(docId, job);
    const isCancelled = () => job.cancelled || taskCtx.signal.aborted;

    const maxInFlight = quality === "neural" && pages.length >= 2 ? 2 : 1;
    type InFlightPage = {
      pageIdx: number;
      prep: PreparedOcrPage;
      recPromise: Promise<OcrPoolRecognition>;
    };
    const inFlight: InFlightPage[] = [];
    let nextIdx = 0;
    let doneCount = 0;
    let cancelled = false;

    const cancelAllInFlight = () => {
      job.cancelled = true;
      ocrPool.cancel(jobId);
      for (const item of inFlight) void item.recPromise.catch(() => {});
      inFlight.length = 0;
    };

    const prepareNext = async (): Promise<boolean> => {
      if (nextIdx >= pages.length || isCancelled()) return false;
      const pageIdx = pages[nextIdx++];
      await taskCtx.yieldIfNeeded();
      if (isCancelled()) return false;

      const needPng = quality !== "neural";
      const prep = await eng.prepareOcrPage(pageIdx, dpi, cleanup, {
        needPng,
        isCancelled,
        detectOrientation:
          cleanup && quality === "neural"
            ? (rgb, w, h) =>
                taskCtx.runOffload(() => ocrPool.detectOrientation(jobId, new Uint8Array(rgb), w, h, uiLang, true))
            : undefined,
      });
      if (isCancelled()) return false;

      const recPromise =
        quality === "neural"
          ? ocrPool.recognizeRgb(jobId, prep.buf, prep.width, prep.height, prep.comps as 1 | 3, {
              lang: langs,
              quality,
              uiLang,
              slot: "main",
              exclusive: true,
            })
          : ocrPool.recognizePng(jobId, prep.png!, {
              lang: langs,
              quality,
              uiLang,
              slot: "main",
              exclusive: true,
            });
      // Attach no-op rejection handler while queued in pipeline; awaited explicitly below.
      void recPromise.catch(() => {});
      inFlight.push({ pageIdx, prep, recPromise });
      return true;
    };

    try {
      while (inFlight.length < maxInFlight && nextIdx < pages.length && !isCancelled()) {
        await prepareNext();
      }

      while (inFlight.length > 0) {
        if (isCancelled()) {
          cancelled = true;
          cancelAllInFlight();
          break;
        }
        const item = inFlight.shift()!;
        runtime.postEvent("ocr-progress", { page: item.pageIdx, done: doneCount, total: pages.length });
        const rec = await taskCtx.runOffload(() => item.recPromise);
        if (isCancelled()) {
          cancelled = true;
          cancelAllInFlight();
          break;
        }
        const committed = eng.commitOcrPage(item.prep, rec.words, isCancelled);
        words += committed.words;
        if (Math.abs(committed.deskewDeg) >= 0.25) deskewed++;
        if (committed.enhanced) enhanced++;
        if (committed.orientedDeg !== 0) oriented++;
        info = committed.info;
        doneCount++;

        while (inFlight.length < maxInFlight && nextIdx < pages.length && !isCancelled()) {
          await prepareNext();
        }
      }
      if (isCancelled()) cancelled = true;
    } catch (err) {
      const wasCancelled = isOcrCancelled(err) || err instanceof OcrCancelledError || isCancelled();
      cancelAllInFlight();
      if (wasCancelled) {
        cancelled = true;
      } else {
        throw err;
      }
    } finally {
      if (activeOcr.get(docId) === job) activeOcr.delete(docId);
      runtime.postEvent("ocr-progress", { page: -1, done: pages.length, total: pages.length });
    }

    return { words, deskewed, enhanced, oriented, info, ...(cancelled ? { cancelled: true } : {}) };
  }

  async function scannedPages(eng: PdfEngine, taskCtx: TaskContext): Promise<number[]> {
    const n = eng.info().pageCount;
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      if (i > 0 && taskCtx.shouldYield()) await taskCtx.yieldIfNeeded();
      if (eng.needsOcr(i)) out.push(i);
    }
    return out;
  }

  async function printFiles(
    eng: PdfEngine,
    dir: string,
    dpi: number,
    pages: number[] | undefined,
    opts: { forceImage?: boolean; autoRotate?: boolean; includeAnnots?: boolean; grayscale?: boolean } | undefined,
    taskCtx: TaskContext,
  ): Promise<PrintSheetInfo[]> {
    const info = eng.info();
    const list = pages ?? Array.from({ length: info.pageCount }, (_, i) => i);
    const autoRotate = opts?.autoRotate ?? true;
    const includeAnnots = opts?.includeAnnots ?? true;
    const forceImage = !!opts?.forceImage;
    const grayscale = !!opts?.grayscale;
    const out: PrintSheetInfo[] = [];

    for (let k = 0; k < list.length; k++) {
      if (k > 0) await taskCtx.yieldIfNeeded();
      const index = list[k];
      progress("Preparing to print", k, list.length);
      const p = info.pages[index];
      const rotate = autoRotate && p.width > p.height;
      const effWpt = rotate ? p.height : p.width;
      const effHpt = rotate ? p.width : p.height;
      const wIn = effWpt / 72;
      const hIn = effHpt / 72;
      const svg = forceImage ? null : eng.printSvg(index, 8_000_000, { autoRotate, includeAnnots });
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
        writeFileSync(join(dir, name), eng.printImage(index, eff, { autoRotate, includeAnnots, grayscale }));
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
    }
    progress("Preparing to print", list.length, list.length);
    return out;
  }

  async function exportImages(
    eng: PdfEngine,
    dir: string,
    base: string,
    pages: number[],
    dpi: number,
    format: "png" | "jpg",
    taskCtx: TaskContext,
  ): Promise<string[]> {
    const digits = Math.max(3, String(eng.info().pageCount).length);
    const out: string[] = [];
    for (let k = 0; k < pages.length; k++) {
      if (k > 0) await taskCtx.yieldIfNeeded();
      const index = pages[k];
      progress("Exporting images", k, pages.length);
      const path = join(dir, `${base}_p${String(index + 1).padStart(digits, "0")}.${format}`);
      writeFileSync(path, eng.pageImage(index, dpi, format));
      out.push(path);
    }
    progress("Exporting images", pages.length, pages.length);
    return out;
  }

  async function batchProcess(
    lang: UiLang,
    paths: string[],
    outDir: string,
    actionOrActions: BatchAction | BatchAction[],
    processedSuffix: string | undefined,
    taskCtx: TaskContext,
  ): Promise<BatchResult> {
    const actions = Array.isArray(actionOrActions) ? actionOrActions : [actionOrActions];
    if (!actions.length) return { processed: 0, failed: [] };
    const failed: { file: string; error: string }[] = [];
    const signedBroken: string[] = [];
    let processed = 0;
    const outputNames: string[] = [];
    const suffix = safeSuffix(processedSuffix);
    const ocrAction = actions.find((a): a is Extract<BatchAction, { kind: "ocr" }> => a.kind === "ocr");
    if (ocrAction) parseLangs(ocrAction.langs, lang);
    const ocrPool = ocrAction ? getPool() : null;
    const batchJobId = ocrAction ? `batch:${++jobSeq}` : "";
    const batesCounters = new Map<number, number>();
    let batesEnd: number | undefined;

    for (let i = 0; i < paths.length; i++) {
      if (i > 0) await taskCtx.yieldIfNeeded();
      const p = paths[i];
      const name = basename(p);
      progress(`Batch (${i + 1}/${paths.length}): ${name}`, i, paths.length);
      const eng = new PdfEngine({ fonts: findSystemFont, lang });
      try {
        const bytes = new Uint8Array(readFileSync(p));
        eng.open(bytes, name.replace(/\.pdf$/i, ""));
        if (eng.needsPassword()) throw new Error(translate(lang, "engine.batchProtected"));
        const wasSigned = eng.hasSignatures();
        let compressOpt: Extract<BatchAction, { kind: "compress" }> | null = null;
        for (let stepIdx = 0; stepIdx < actions.length; stepIdx++) {
          const action = actions[stepIdx];
          switch (action.kind) {
            case "ocr": {
              const total = eng.info().pageCount;
              for (let pg = 0; pg < total; pg++) {
                await taskCtx.yieldIfNeeded();
                if (!eng.needsOcr(pg)) continue;
                const prep = await eng.prepareOcrPage(pg, 300, true, {
                  needPng: false,
                  detectOrientation: (rgb, w, h) =>
                    taskCtx.runOffload(() =>
                      ocrPool!.detectOrientation(batchJobId, new Uint8Array(rgb), w, h, lang, true),
                    ),
                });
                const rec = await taskCtx.runOffload(() =>
                  ocrPool!.recognizeRgb(batchJobId, prep.buf, prep.width, prep.height, prep.comps as 1 | 3, {
                    lang: action.langs,
                    quality: "neural",
                    uiLang: lang,
                    slot: "main",
                    exclusive: true,
                  }),
                );
                eng.commitOcrPage(prep, rec.words);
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
        if (wasSigned && (compressOpt !== null || eng.saveMode() === "rewrite")) {
          signedBroken.push(name);
        }
        const outBytes = compressOpt
          ? compressOpt.optimize
            ? eng.exportOptimized(compressOpt.optimize).bytes
            : eng.exportCompressed(compressOpt.level).bytes
          : eng.save();
        let outPath: string;
        try {
          outPath = writeBatchOutputExclusive(outDir, name, outBytes, { suffix, taken: outputNames });
        } catch (cause) {
          throw new Error(translate(lang, "engine.batchNoFreeName", { name }), { cause });
        }
        outputNames.push(outPath);
        processed++;
      } catch (e) {
        failed.push({ file: name, error: e instanceof Error ? e.message : String(e) });
      } finally {
        eng.close();
      }
    }
    progress("Batch finished", paths.length, paths.length);
    return {
      processed,
      failed,
      ...(batesEnd !== undefined ? { batesEnd } : {}),
      ...(signedBroken.length ? { signedBroken } : {}),
    };
  }

  return {
    progress,
    cancelOcrForDoc,
    disposePool,
    ensureReadableText,
    ocrPages,
    scannedPages,
    printFiles,
    exportImages,
    batchProcess,
    redactByPatterns: async (eng: PdfEngine, req: SmartRedactRequest, taskCtx: TaskContext) => {
      await ensureReadableText(eng, taskCtx);
      return eng.redactByPatterns(req);
    },
  };
}
