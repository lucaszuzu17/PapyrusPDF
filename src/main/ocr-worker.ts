// Dedicated OCR worker thread: keeps ONNX Runtime (PaddleOCR) and Tesseract execution off the
// shared MuPDF engine thread so active-tab rendering stays responsive during multi-page OCR.
// Supports zero-copy transferred image buffers, mid-job cancellation (<300 ms), and idle auto-unload.
import { parentPort, workerData } from "node:worker_threads";
import type { OcrWord } from "../engine/core.ts";
import { createOcrManager, type OcrManagerStats, type OcrQuality, type OcrSlot } from "../engine/ocr-node.ts";
import { isOcrCancelled, type OrientationResult, type PaddleEngineOptions } from "../engine/ocr-paddle.ts";
import { asUiLang } from "../shared/i18n.ts";

export interface OcrWorkerInitData {
  ocrCache: string;
  idleMs?: number;
  paddleOpts?: PaddleEngineOptions;
}

export type OcrWorkerRequest =
  | {
      type: "detectOrientation";
      id: number;
      jobId?: number;
      buf: Uint8Array;
      width: number;
      height: number;
      comps: number;
      langs: string;
      quality: OcrQuality;
      uiLang: unknown;
      slot?: OcrSlot;
    }
  | {
      type: "recognize";
      id: number;
      jobId?: number;
      buf?: Uint8Array;
      width?: number;
      height?: number;
      comps?: number;
      png?: Uint8Array;
      langs: string;
      quality: OcrQuality;
      uiLang: unknown;
      slot?: OcrSlot;
    }
  | {
      type: "cancel";
      id?: number;
      jobId: number;
    }
  | {
      type: "clearCancel";
      jobId: number;
    }
  | {
      type: "dispose";
      id?: number;
      slot?: OcrSlot;
    }
  | {
      type: "stats";
      id: number;
    };

export type OcrWorkerResponse =
  | { id: number; ok: true; orientation?: OrientationResult; words?: OcrWord[]; stats?: OcrManagerStats }
  | { id: number; ok: false; cancelled?: boolean; error: string };

if (parentPort) {
  const port = parentPort;
  const init = (workerData ?? {}) as Partial<OcrWorkerInitData>;
  const manager = createOcrManager({
    cachePath: init.ocrCache ?? "",
    idleMs: init.idleMs ?? 60_000,
    paddleOpts: init.paddleOpts,
  });

  const cancelledJobs = new Set<number>();
  const isJobCancelled = (jobId?: number) => () => jobId !== undefined && cancelledJobs.has(jobId);

  // Serialize det+rec separately from doc_ori (different ONNX sessions) so page N+1 orientation (3 ms)
  // never stalls behind page N's recognition (~800 ms) during multi-page pipelining.
  let recTail: Promise<void> = Promise.resolve();
  let oriTail: Promise<void> = Promise.resolve();
  const enqueueRec = (fn: () => Promise<void>) => {
    recTail = recTail.then(fn, fn);
  };
  const enqueueOri = (fn: () => Promise<void>) => {
    oriTail = oriTail.then(fn, fn);
  };

  port.on("message", (msg: OcrWorkerRequest) => {
    if (msg.type === "cancel") {
      cancelledJobs.add(msg.jobId);
      if (msg.id !== undefined) port.postMessage({ id: msg.id, ok: true } satisfies OcrWorkerResponse);
      return;
    }

    if (msg.type === "clearCancel") {
      cancelledJobs.delete(msg.jobId);
      return;
    }

    if (msg.type === "stats") {
      port.postMessage({ id: msg.id, ok: true, stats: manager.stats() } satisfies OcrWorkerResponse);
      return;
    }

    if (msg.type === "dispose") {
      const waitBoth = Promise.allSettled([recTail, oriTail]).then(async () => {
        try {
          await manager.dispose(msg.slot);
        } finally {
          if (msg.id !== undefined) port.postMessage({ id: msg.id, ok: true } satisfies OcrWorkerResponse);
        }
      });
      recTail = waitBoth;
      oriTail = waitBoth;
      return;
    }

    if (msg.type === "detectOrientation") {
      enqueueOri(async () => {
        const check = isJobCancelled(msg.jobId);
        if (check()) {
          port.postMessage({ id: msg.id, ok: false, cancelled: true, error: "" } satisfies OcrWorkerResponse);
          return;
        }
        let release: (() => void) | null = null;
        try {
          const acquired = await manager.acquire(msg.langs, asUiLang(msg.uiLang), msg.quality, msg.slot ?? "main");
          release = acquired.release;
          if (check()) {
            port.postMessage({ id: msg.id, ok: false, cancelled: true, error: "" } satisfies OcrWorkerResponse);
            return;
          }
          const orientation: OrientationResult = acquired.recognize.detectOrientation
            ? await acquired.recognize.detectOrientation(msg.buf, msg.width, msg.height, msg.comps)
            : { angle: 0, fixCwDeg: 0, confidence: 1 };
          port.postMessage({ id: msg.id, ok: true, orientation } satisfies OcrWorkerResponse);
        } catch (err) {
          port.postMessage({
            id: msg.id,
            ok: false,
            cancelled: isOcrCancelled(err),
            error: err instanceof Error ? err.message : String(err),
          } satisfies OcrWorkerResponse);
        } finally {
          release?.();
        }
      });
      return;
    }

    if (msg.type === "recognize") {
      enqueueRec(async () => {
        const check = isJobCancelled(msg.jobId);
        if (check()) {
          port.postMessage({ id: msg.id, ok: false, cancelled: true, error: "" } satisfies OcrWorkerResponse);
          return;
        }
        let release: (() => void) | null = null;
        try {
          const acquired = await manager.acquire(msg.langs, asUiLang(msg.uiLang), msg.quality, msg.slot ?? "main");
          release = acquired.release;
          if (check()) {
            port.postMessage({ id: msg.id, ok: false, cancelled: true, error: "" } satisfies OcrWorkerResponse);
            return;
          }
          let words: OcrWord[];
          if (acquired.recognize.recognizeRgb && msg.buf && msg.width && msg.height) {
            words = await acquired.recognize.recognizeRgb(msg.buf, msg.width, msg.height, msg.comps ?? 1, check);
          } else if (msg.png && msg.png.length > 0) {
            words = await acquired.recognize(msg.png);
          } else {
            words = [];
          }
          if (check()) {
            port.postMessage({ id: msg.id, ok: false, cancelled: true, error: "" } satisfies OcrWorkerResponse);
            return;
          }
          port.postMessage({ id: msg.id, ok: true, words } satisfies OcrWorkerResponse);
        } catch (err) {
          port.postMessage({
            id: msg.id,
            ok: false,
            cancelled: isOcrCancelled(err),
            error: err instanceof Error ? err.message : String(err),
          } satisfies OcrWorkerResponse);
        } finally {
          release?.();
        }
      });
    }
  });

  port.on("close", () => {
    void manager.dispose();
  });
}
