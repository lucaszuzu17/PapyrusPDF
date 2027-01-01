// Engine thread: keeps the open documents (one per tab) and answers the interface's calls
// through a 4-lane priority scheduler, byte-bounded render cache, and dedicated OCR worker pool.
import { writeFileSync } from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import { PdfEngine } from "../engine/core.ts";
import type { OcrQuality } from "../engine/ocr-node.ts";
import type { BatchAction, SmartRedactRequest } from "../engine/types.ts";
import type { EngineCallMeta } from "../preload/index.ts";
import {
  checkEngineCall,
  type EngineActionArgs,
  type EngineActionName,
  type EngineActionResult,
  type EngineCaller,
  type WorkerActions,
} from "../shared/engine-actions.ts";
import { asUiLang } from "../shared/i18n.ts";
import { createWorkerOps } from "./engine-worker-ops.ts";
import { cloneForTransfer, RenderCache, type RenderedBitmap, scaleKey } from "./render-cache.ts";
import { findSystemFont } from "./system-fonts.ts";
import { type TaskContext, type TaskMode, type WorkerPriority, WorkerScheduler } from "./worker-scheduler.ts";

type CallMessage = {
  type?: "call";
  id: number;
  doc: number;
  caller: EngineCaller;
  lang: unknown;
  method: string;
  args: unknown[];
  meta?: EngineCallMeta;
};
type CancelKeyMessage = { type: "cancelKey"; cancelKey: string };
type ShutdownMessage = { type: "shutdown"; id: number };
type IncomingMessage = CallMessage | CancelKeyMessage | ShutdownMessage;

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

const scheduler = new WorkerScheduler();
const renderCache = new RenderCache();
const initData = (workerData ?? {}) as { ocrCache?: string; ocrWorkerPath?: string };
const ops = createWorkerOps({
  ocrCache: initData.ocrCache ?? "",
  ocrWorkerPath: initData.ocrWorkerPath,
  postEvent: (event, data) => parentPort!.postMessage({ event, data }),
});

const READ_METHODS = new Set<string>([
  "needsPassword",
  "info",
  "hasSignatures",
  "saveMode",
  "peekBytes",
  "draftBytes",
  "render",
  "pageText",
  "search",
  "layers",
  "links",
  "annotations",
  "allAnnotations",
  "commentsSummary",
  "exportCommentsSummary",
  "saveCommentsSummary",
  "fields",
  "extractPages",
  "split",
  "pageImage",
  "exportImages",
  "attachments",
  "getAttachmentData",
  "exportProtected",
  "exportUnprotected",
  "inspectPfx",
  "verifySignatures",
  "auditSpace",
  "exportCompressed",
  "exportOptimized",
  "comparePdf",
  "saveDocx",
  "saveText",
  "saveCsv",
  "scannedPages",
  "printFiles",
  "writeRecoveryDraft",
  "batchProcess",
]);

const BACKGROUND_METHODS = new Set<string>([
  "printFiles",
  "ocrPages",
  "batchProcess",
  "scannedPages",
  "exportImages",
  "search",
  "saveDocx",
  "saveText",
  "saveCsv",
  "saveCommentsSummary",
  "writeRecoveryDraft",
  "draftBytes",
  "exportCompressed",
  "exportOptimized",
  "comparePdf",
]);

const NORMAL_METHODS = new Set<string>(["allAnnotations", "commentsSummary", "attachments", "auditSpace"]);
const URGENT_METHODS = new Set<string>(["dispose", "cancelOpen", "open", "unlock", "needsPassword"]);

function classifyCall(
  method: string,
  args: unknown[],
  meta?: EngineCallMeta,
): { priority: WorkerPriority; mode: TaskMode } {
  const mode: TaskMode = READ_METHODS.has(method) ? "read" : "write";
  if (meta?.priority) return { priority: meta.priority, mode };
  if (method === "render") {
    const scale = typeof args[1] === "number" ? args[1] : 1;
    return { priority: scale <= 0.4 ? "normal" : "urgent", mode };
  }
  if (URGENT_METHODS.has(method)) return { priority: "urgent", mode };
  if (BACKGROUND_METHODS.has(method)) return { priority: "background", mode };
  if (NORMAL_METHODS.has(method)) return { priority: "normal", mode };
  return { priority: "interactive", mode };
}

type SpecialHandler<N extends EngineActionName> = (
  engine: PdfEngine,
  docId: number,
  taskCtx: TaskContext,
  ...args: EngineActionArgs<N>
) => EngineActionResult<N> | Promise<EngineActionResult<N>>;

type SpecialHandlers = { [N in Exclude<keyof WorkerActions, "dispose" | "cancelOcr">]: SpecialHandler<N> } & {
  [N in Exclude<EngineActionName, keyof WorkerActions>]?: SpecialHandler<N>;
};

const special: SpecialHandlers = {
  async pageText(eng, _doc, taskCtx, index: number) {
    await ops.ensureReadableText(eng, taskCtx, index);
    return eng.pageText(index);
  },
  async search(eng, _doc, taskCtx, needle: string) {
    await ops.ensureReadableText(eng, taskCtx);
    return eng.searchAsync(needle, {
      shouldYield: () => taskCtx.shouldYield(),
      yieldIfNeeded: () => taskCtx.yieldIfNeeded(),
    });
  },
  async replaceText(
    eng,
    _doc,
    taskCtx,
    needle: string,
    replacement: string,
    opts?: { page?: number; matchCase?: boolean },
  ) {
    await ops.ensureReadableText(eng, taskCtx, opts?.page);
    return eng.replaceText(needle, replacement, opts);
  },
  async redactByPatterns(eng, _doc, taskCtx, req: SmartRedactRequest) {
    return ops.redactByPatterns(eng, req, taskCtx);
  },
  async autoOutline(eng, _doc, taskCtx) {
    await ops.ensureReadableText(eng, taskCtx);
    return eng.autoOutline();
  },
  async commentsSummary(eng, _doc, taskCtx) {
    await ops.ensureReadableText(eng, taskCtx);
    return eng.commentsSummary();
  },
  async saveCommentsSummary(eng, _doc, taskCtx, path: string, format: "md" | "csv" | "pdf") {
    await ops.ensureReadableText(eng, taskCtx);
    const bytes = eng.exportCommentsSummary(format);
    writeFileSync(path, bytes);
    return bytes.length;
  },
  async autoDetectFields(eng, _doc, taskCtx, page: number) {
    await ops.ensureReadableText(eng, taskCtx, page);
    return eng.autoDetectFields(page);
  },
  ocrPages(
    eng,
    docId,
    taskCtx,
    pages: number[],
    dpi = 300,
    langs = "por",
    quality: OcrQuality = "neural",
    cleanup = true,
  ) {
    return ops.ocrPages(eng, docId, pages, dpi, langs, quality, cleanup, taskCtx);
  },
  scannedPages(eng, _doc, taskCtx) {
    return ops.scannedPages(eng, taskCtx);
  },
  printFiles(eng, _doc, taskCtx, dir, dpi, pages, opts) {
    return ops.printFiles(eng, dir, dpi, pages, opts, taskCtx);
  },
  exportImages(eng, _doc, taskCtx, dir, base, pages, dpi, format) {
    return ops.exportImages(eng, dir, base, pages, dpi, format, taskCtx);
  },
  async saveDocx(eng, _doc, taskCtx, path: string) {
    await ops.ensureReadableText(eng, taskCtx);
    const bytes = eng.exportDocx((done, total) => ops.progress("Converting to Word", done, total));
    writeFileSync(path, bytes);
    return bytes.length;
  },
  async saveText(eng, _doc, taskCtx, path: string) {
    await ops.ensureReadableText(eng, taskCtx);
    const text = eng.exportText();
    writeFileSync(path, `\ufeff${text}`, "utf8");
    return text.length;
  },
  async saveCsv(eng, _doc, taskCtx, path: string) {
    await ops.ensureReadableText(eng, taskCtx);
    const csv = eng.exportCsv();
    writeFileSync(path, `\ufeff${csv}`, "utf8");
    return csv.length;
  },
  batchProcess(
    eng,
    _doc,
    taskCtx,
    paths: string[],
    outDir: string,
    actionOrActions: BatchAction | BatchAction[],
    processedSuffix?: string,
  ) {
    return ops.batchProcess(eng.language(), paths, outDir, actionOrActions, processedSuffix, taskCtx);
  },
  writeRecoveryDraft(eng, _doc, _taskCtx, tmpPath: string, maxBytes?: number) {
    return eng.writeRecoveryDraftToFile(tmpPath, maxBytes);
  },
};

type CachedRenderOutcome = { bitmap: RenderedBitmap; cached: boolean };

parentPort!.on("close", () => {
  void ops.disposePool();
});

parentPort!.on("message", (msg: IncomingMessage) => {
  if (msg.type === "cancelKey") {
    scheduler.cancelByKey(msg.cancelKey);
    return;
  }

  if (msg.type === "shutdown") {
    void (async () => {
      try {
        for (const docId of [...engines.keys()]) {
          ops.cancelOcrForDoc(docId);
          scheduler.cancelDoc(docId);
        }
        await ops.disposePool();
        for (const [docId, eng] of engines) {
          eng.close();
          renderCache.invalidateDoc(docId);
        }
        engines.clear();
        renderCache.clear();
      } finally {
        parentPort!.postMessage({ id: msg.id, result: true });
      }
    })();
    return;
  }

  const { id, doc, caller, lang, method, args, meta } = msg;
  // Only the actions on the allowed list run, with arguments that pass its checks (FR6.5).
  const refused = checkEngineCall(method, args, caller);
  if (refused) {
    parentPort!.postMessage({ id, refused });
    return;
  }

  // Out-of-band OCR cancellation: never waits behind the active OCR job.
  if (method === "cancelOcr") {
    const cancelled = ops.cancelOcrForDoc(doc);
    parentPort!.postMessage({ id, result: cancelled });
    return;
  }

  if (method === "dispose") {
    ops.cancelOcrForDoc(doc);
    scheduler.cancelDoc(doc, { readsOnly: true });
    renderCache.invalidateDoc(doc);
    void scheduler
      .enqueue({
        id,
        docId: doc,
        priority: "urgent",
        mode: "write",
        run: () => {
          engines.get(doc)?.close();
          engines.delete(doc);
          renderCache.invalidateDoc(doc);
          return true;
        },
      })
      .then(
        (result) => parentPort!.postMessage({ id, result }),
        (e) => parentPort!.postMessage({ id, error: e instanceof Error ? e.message : String(e) }),
      );
    return;
  }

  const { priority, mode } = classifyCall(method, args, meta);

  if (method === "render") {
    const page = args[0] as number;
    const scale = args[1] as number;
    const dedupeKey = `render:${doc}:${page}:${scaleKey(scale)}`;
    void scheduler
      .enqueueDetailed<CachedRenderOutcome>({
        id,
        docId: doc,
        priority,
        mode: "read",
        cancelKey: meta?.cancelKey,
        dedupeKey,
        run: () => {
          const engine = engineFor(doc);
          engine.setLanguage(asUiLang(lang));
          const rev = engine.revisionState();
          const key = { docId: doc, ...rev, page, scale };
          const hit = renderCache.get(key);
          if (hit) return { bitmap: hit, cached: true };
          const bitmap = engine.render(page, scale);
          const stored = renderCache.set(key, bitmap);
          return { bitmap, cached: stored };
        },
      })
      .then(
        (scheduled) => {
          const { bitmap, cached } = scheduled.value;
          // Never transfer a cached or coalesced-shared ArrayBuffer directly.
          const exclusive = !cached && !scheduled.shared;
          const { rgba, transfer } = cloneForTransfer(bitmap.rgba, exclusive);
          parentPort!.postMessage({ id, result: { width: bitmap.width, height: bitmap.height, rgba } }, transfer);
        },
        (e) => parentPort!.postMessage({ id, error: e instanceof Error ? e.message : String(e) }),
      );
    return;
  }

  void scheduler
    .enqueue({
      id,
      docId: doc,
      priority,
      mode,
      cancelKey: meta?.cancelKey,
      run: async (taskCtx) => {
        const engine = engineFor(doc);
        engine.setLanguage(asUiLang(lang));
        if (Object.hasOwn(special, method)) {
          const handler = (special as Record<string, (...a: unknown[]) => unknown>)[method];
          return await handler(engine, doc, taskCtx, ...args);
        }
        const fn: unknown = (engine as unknown as Record<string, unknown>)[method];
        if (typeof fn !== "function") throw new Error(`Missing engine action: ${method}`);
        return await fn.apply(engine, args);
      },
    })
    .then(
      (result) => {
        const transfer: ArrayBuffer[] = [];
        const rgba = result ? (result as { rgba?: unknown }).rgba : undefined;
        if (rgba instanceof Uint8ClampedArray) {
          const safe = cloneForTransfer(rgba, true);
          (result as { rgba: Uint8ClampedArray }).rgba = safe.rgba;
          transfer.push(...safe.transfer);
        }
        parentPort!.postMessage({ id, result }, transfer);
      },
      (e) => parentPort!.postMessage({ id, error: e instanceof Error ? e.message : String(e) }),
    );
});
