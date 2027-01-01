// Offline OCR in Node: neural PaddleOCR (PP-OCRv4/v5 ONNX + auto-orientation) as the default,
// with the bundled Tesseract 4.0 (best / fast) as the alternative and fallback.
// Both onnxruntime-node and tesseract.js are loaded lazily on first OCR call so normal PDF reading pays zero cost.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { cpus } from "node:os";
import { dirname, join } from "node:path";
import type { Worker } from "tesseract.js";
import { translate, type UiLang } from "../shared/i18n.ts";
import type { OcrWord, Recognizer } from "./core.ts";
import {
  createPaddleEngine,
  isPaddleAvailable,
  OcrCancelledError,
  type OrientationResult,
  type PaddleEngineOptions,
} from "./ocr-paddle.ts";

const req = createRequire(import.meta.url);

let tesseractModule: typeof import("tesseract.js") | null = null;
let tesseractPromise: Promise<typeof import("tesseract.js")> | null = null;

async function loadTesseract(): Promise<typeof import("tesseract.js")> {
  if (tesseractModule) return tesseractModule;
  if (!tesseractPromise) {
    tesseractPromise = import("tesseract.js").then((mod) => {
      tesseractModule = mod;
      return mod;
    });
  }
  return tesseractPromise;
}

/** Whether tesseract.js has been imported in this process (used by lazy-loading tests). */
export function isTesseractLoaded(): boolean {
  return tesseractModule !== null;
}

/** OCR languages that come with the program (Tesseract code → name). */
export const OCR_LANGUAGES = { por: "Portuguese", eng: "English", spa: "Spanish" } as const;
export type OcrLang = keyof typeof OCR_LANGUAGES;
export type OcrQuality = "neural" | "best" | "fast";
export type CancelCheck = () => boolean;

export type CancellableRecognizer = Recognizer & {
  recognizeRgb?: (
    rgb: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    comps?: number,
    isCancelled?: CancelCheck,
  ) => Promise<OcrWord[]>;
  detectOrientation?: (
    rgb: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    comps?: number,
  ) => Promise<OrientationResult>;
};

export interface RecognizerHandle {
  recognize: CancellableRecognizer;
  engineKind: "paddle" | "tesseract";
  dispose: () => Promise<void>;
}

/** Model file of a language inside the package @tesseract.js-data/<language>. */
export function modelPath(lang: OcrLang, quality: "best" | "fast" = "best"): string {
  const pkgDir = dirname(req.resolve(`@tesseract.js-data/${lang}/package.json`));
  const best = join(pkgDir, "4.0.0_best_int", `${lang}.traineddata.gz`);
  if (quality === "best" && existsSync(best)) return best;
  return join(pkgDir, "4.0.0", `${lang}.traineddata.gz`);
}

/** "por+eng" → ["por", "eng"], refusing languages that do not come with the program. */
export function parseLangs(langs: string, uiLang: UiLang = "pt"): OcrLang[] {
  const list = langs
    .split("+")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!list.length) throw new Error(translate(uiLang, "engine.ocrNoLanguage"));
  for (const lang of list) {
    if (!(lang in OCR_LANGUAGES)) throw new Error(translate(uiLang, "engine.ocrUnknownLanguage", { lang }));
  }
  return list as OcrLang[];
}

function prepareTesseractCache(cachePath: string, list: OcrLang[], tessQuality: "best" | "fast"): string {
  const dir = join(cachePath, tessQuality);
  mkdirSync(dir, { recursive: true });
  for (const l of list) {
    const target = join(dir, `${l}.traineddata`);
    if (!existsSync(target)) copyFileSync(modelPath(l, tessQuality), target);
  }
  return dir;
}

async function createTesseractWorker(cacheDir: string, list: OcrLang[], tessQuality: "best" | "fast"): Promise<Worker> {
  const { createWorker } = await loadTesseract();
  const worker: Worker = await createWorker(list.join("+"), 1, {
    langPath: dirname(modelPath(list[0], tessQuality)),
    cachePath: cacheDir,
    gzip: true,
    errorHandler: () => {},
  });
  await worker.setParameters({
    user_defined_dpi: "300",
    preserve_interword_spaces: "1",
  });
  return worker;
}

async function recognizeWithTesseractWorker(worker: Worker, png: Uint8Array): Promise<OcrWord[]> {
  const { data } = await worker.recognize(Buffer.from(png), {}, { blocks: true, text: false });
  const words: OcrWord[] = [];
  for (const b of data.blocks ?? []) {
    for (const p of b.paragraphs) {
      for (const l of p.lines) {
        for (const w of l.words) {
          if (!w.text.trim()) continue;
          const symbols = (w.symbols ?? []).map((s) => ({
            text: s.text,
            bbox: [s.bbox.x0, s.bbox.y0, s.bbox.x1, s.bbox.y1] as [number, number, number, number],
            confidence: s.confidence,
          }));
          words.push({
            text: w.text,
            bbox: [w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1],
            confidence: w.confidence,
            symbols,
          });
        }
      }
    }
  }
  return words;
}

export async function createRecognizer(
  cachePath: string,
  langs = "por",
  quality: OcrQuality = "neural",
  uiLang: UiLang = "pt",
  paddleOpts?: PaddleEngineOptions,
): Promise<RecognizerHandle> {
  const list = parseLangs(langs, uiLang);

  // Default "neural" mode: PaddleOCR PP-OCRv4 Det + PP-OCRv5 Latin Rec (PT/EN/ES at once) + DocOri 0°/90°/180°/270°
  if (quality === "neural" && isPaddleAvailable()) {
    const paddle = await createPaddleEngine(undefined, uiLang, paddleOpts);
    const recognize: CancellableRecognizer = Object.assign((png: Uint8Array) => paddle.recognize(png), {
      recognizeRgb: paddle.recognizeRgb,
      detectOrientation: paddle.detectOrientation,
    });
    return { recognize, engineKind: "paddle", dispose: paddle.dispose };
  }

  // Tesseract ("best" or "fast", or automatic fallback if ONNX files are missing)
  const tessQuality: "best" | "fast" = quality === "fast" ? "fast" : "best";
  const dir = prepareTesseractCache(cachePath, list, tessQuality);
  const worker = await createTesseractWorker(dir, list, tessQuality);
  const recognize: CancellableRecognizer = async (png) => recognizeWithTesseractWorker(worker, png);
  return {
    recognize,
    engineKind: "tesseract",
    dispose: async () => {
      await worker.terminate();
    },
  };
}

export interface TesseractPool {
  size: number;
  recognize: (png: Uint8Array, isCancelled?: CancelCheck) => Promise<OcrWord[]>;
  dispose: () => Promise<void>;
}

/** Bounded pool of single-threaded Tesseract WASM workers for multi-page Tesseract throughput. */
export async function createTesseractPool(
  cachePath: string,
  langs = "por",
  quality: "best" | "fast" = "best",
  size?: number,
  uiLang: UiLang = "pt",
): Promise<TesseractPool> {
  const list = parseLangs(langs, uiLang);
  const dir = prepareTesseractCache(cachePath, list, quality);
  const defaultSize = Math.max(1, Math.min(4, Math.floor(cpus().length / 2)));
  const poolSize = Math.max(1, Math.min(4, size ?? defaultSize));
  const workers = await Promise.all(Array.from({ length: poolSize }, () => createTesseractWorker(dir, list, quality)));
  const idle: Worker[] = [...workers];
  const waiters: ((w: Worker) => void)[] = [];
  let disposed = false;

  const acquire = (): Promise<Worker> => {
    const w = idle.pop();
    if (w) return Promise.resolve(w);
    return new Promise((resolve) => waiters.push(resolve));
  };

  const release = (w: Worker) => {
    if (disposed) return;
    const next = waiters.shift();
    if (next) next(w);
    else idle.push(w);
  };

  const recognize = async (png: Uint8Array, isCancelled?: CancelCheck): Promise<OcrWord[]> => {
    if (isCancelled?.()) throw new OcrCancelledError();
    const w = await acquire();
    try {
      if (isCancelled?.()) throw new OcrCancelledError();
      return await recognizeWithTesseractWorker(w, png);
    } finally {
      release(w);
    }
  };

  const dispose = async () => {
    if (disposed) return;
    disposed = true;
    idle.length = 0;
    await Promise.all(workers.map((w) => w.terminate().catch(() => {})));
  };

  return { size: poolSize, recognize, dispose };
}

export type OcrSlot = "main" | "type3";

export interface OcrManagerOptions {
  cachePath: string;
  /** Idle TTL in ms before cached ONNX/Tesseract sessions auto-dispose (0 disables auto-unload). Default: 60s. */
  idleMs?: number;
  paddleOpts?: PaddleEngineOptions;
}

export interface OcrManagerStats {
  slots: { slot: OcrSlot; key: string; engineKind: "paddle" | "tesseract" }[];
  activeJobs: number;
}

export interface OcrManager {
  /** Acquires a reusable recognizer for `slot` (`"main"` or `"type3"`), keeping Type 3 from evicting PaddleOCR. */
  acquire: (
    langs: string,
    uiLang: UiLang,
    quality?: OcrQuality,
    slot?: OcrSlot,
  ) => Promise<{
    recognize: CancellableRecognizer;
    engineKind: "paddle" | "tesseract";
    release: () => void;
  }>;
  /** Disposes one slot or all slots immediately, freeing ONNX/Tesseract memory. */
  dispose: (slot?: OcrSlot) => Promise<void>;
  stats: () => OcrManagerStats;
}

interface SlotEntry {
  key: string;
  handle: RecognizerHandle;
  timer: ReturnType<typeof setTimeout> | null;
  inUse: number;
}

/**
 * Manages OCR recognizer lifecycles with:
 * - Lazy loading (zero import/session cost until first OCR call)
 * - Separate `"main"` and `"type3"` slots so Type 3 font recovery never evicts a warm PaddleOCR session
 * - Automatic idle unloading after `idleMs` (default 60s) to release ONNX/Tesseract RAM
 */
export function createOcrManager(opts: OcrManagerOptions): OcrManager {
  const idleMs = opts.idleMs ?? 60_000;
  const slots = new Map<OcrSlot, SlotEntry>();
  const inflight = new Map<OcrSlot, Promise<SlotEntry>>();

  const clearSlotTimer = (entry: SlotEntry) => {
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
  };

  const disposeSlot = async (slot: OcrSlot) => {
    const entry = slots.get(slot);
    if (!entry) return;
    clearSlotTimer(entry);
    slots.delete(slot);
    await entry.handle.dispose().catch(() => {});
  };

  const scheduleIdle = (slot: OcrSlot, entry: SlotEntry) => {
    clearSlotTimer(entry);
    if (idleMs <= 0 || entry.inUse > 0) return;
    entry.timer = setTimeout(() => {
      const current = slots.get(slot);
      if (current === entry && current.inUse === 0) {
        void disposeSlot(slot);
      }
    }, idleMs);
    // Never keep a Node worker or test process alive solely for an idle cleanup timer.
    entry.timer.unref?.();
  };

  const acquire = async (
    langs: string,
    uiLang: UiLang,
    quality: OcrQuality = "neural",
    slot: OcrSlot = "main",
  ): Promise<{ recognize: CancellableRecognizer; engineKind: "paddle" | "tesseract"; release: () => void }> => {
    const pending = inflight.get(slot);
    if (pending) await pending.catch(() => {});

    const key = quality === "neural" && isPaddleAvailable() ? "latin@neural" : `${langs}@${quality}`;
    let entry = slots.get(slot);
    if (entry && entry.key !== key) {
      await disposeSlot(slot);
      entry = undefined;
    }

    if (!entry) {
      const loading = (async (): Promise<SlotEntry> => {
        const handle = await createRecognizer(opts.cachePath, langs, quality, uiLang, opts.paddleOpts);
        const created: SlotEntry = { key, handle, timer: null, inUse: 0 };
        slots.set(slot, created);
        return created;
      })();
      inflight.set(slot, loading);
      try {
        entry = await loading;
      } finally {
        if (inflight.get(slot) === loading) inflight.delete(slot);
      }
    }

    clearSlotTimer(entry);
    entry.inUse++;
    let released = false;
    const captured = entry;
    const release = () => {
      if (released) return;
      released = true;
      captured.inUse = Math.max(0, captured.inUse - 1);
      if (slots.get(slot) === captured) scheduleIdle(slot, captured);
    };

    return {
      recognize: entry.handle.recognize,
      engineKind: entry.handle.engineKind,
      release,
    };
  };

  const dispose = async (slot?: OcrSlot) => {
    if (slot) {
      await disposeSlot(slot);
      return;
    }
    await Promise.all([...slots.keys()].map((s) => disposeSlot(s)));
  };

  const stats = (): OcrManagerStats => {
    const list: OcrManagerStats["slots"] = [];
    let activeJobs = 0;
    for (const [slot, entry] of slots) {
      list.push({ slot, key: entry.key, engineKind: entry.handle.engineKind });
      activeJobs += entry.inUse;
    }
    return { slots: list, activeJobs };
  };

  return { acquire, dispose, stats };
}
