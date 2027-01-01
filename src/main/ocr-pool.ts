// Lazy, bounded pool of dedicated OCR worker threads (`ocr-worker.ts`).
// Zero workers are spawned while the user only reads PDFs; multi-page OCR scales up to 2 workers
// on >=4-core CPUs, supports zero-copy Transferables, fast mid-job cancellation (<300 ms),
// unblocked orientation probes, and automatic idle worker shutdown.
import { cpus } from "node:os";
import { type Transferable, Worker } from "node:worker_threads";
import type { OcrWord } from "../engine/core.ts";
import type { OcrQuality, OcrSlot } from "../engine/ocr-node.ts";
import { defaultIntraOpThreads, OcrCancelledError } from "../engine/ocr-paddle.ts";
import type { QuarterTurn } from "../engine/ocr-prep.ts";
import type { OcrWorkerInitData, OcrWorkerRequest, OcrWorkerResponse } from "./ocr-worker.ts";

export interface OcrPoolOptions {
  cachePath: string;
  modelsDir?: string;
  workerCount?: number;
  idleMs?: number;
  resolveWorkerUrl?: () => URL | string;
  createWorker?: (workerData: OcrWorkerInitData) => Worker;
}

export interface OcrPoolRecOptions {
  lang: string;
  quality: OcrQuality;
  uiLang?: string;
  slot?: OcrSlot;
  /** True when the caller transfers exclusive ownership of `pixels`/`png` (avoids cloning). */
  exclusive?: boolean;
}

export interface OcrPoolOrientation {
  angle: QuarterTurn;
  fixCwDeg: QuarterTurn;
  confidence: number;
}

export interface OcrPoolRecognition {
  words: OcrWord[];
  engine: string;
}

export interface OcrPoolStats {
  activeWorkers: number;
  queuedJobs: number;
}

export interface OcrPool {
  detectOrientation: (
    jobId: string,
    rgb: Uint8Array,
    w: number,
    h: number,
    uiLang?: string,
    exclusive?: boolean,
  ) => Promise<OcrPoolOrientation>;
  recognizeRgb: (
    jobId: string,
    pixels: Uint8Array,
    w: number,
    h: number,
    comps: 1 | 3,
    opts: OcrPoolRecOptions,
  ) => Promise<OcrPoolRecognition>;
  recognizePng: (jobId: string, png: Uint8Array, opts: OcrPoolRecOptions) => Promise<OcrPoolRecognition>;
  cancel: (jobId: string) => void;
  dispose: () => Promise<void>;
  stats: () => OcrPoolStats;
}

interface PendingReq {
  id: number;
  jobId: string;
  kind: "ori" | "rec";
  resolve: (res: OcrWorkerResponse) => void;
  reject: (err: Error) => void;
}

interface QueuedRec {
  jobId: string;
  numJobId: number;
  request: Omit<Extract<OcrWorkerRequest, { type: "recognize" }>, "id">;
  transfer: Transferable[];
  engineLabel: string;
  resolve: (res: OcrPoolRecognition) => void;
  reject: (err: Error) => void;
}

interface WorkerSlot {
  worker: Worker;
  busyRec: boolean;
  inFlightOri: number;
  pending: Map<number, PendingReq>;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

function prepareTransfer(buf: Uint8Array, exclusive: boolean): { bytes: Uint8Array; transfer: Transferable[] } {
  if (
    exclusive &&
    buf.byteOffset === 0 &&
    buf.byteLength === buf.buffer.byteLength &&
    buf.buffer instanceof ArrayBuffer
  ) {
    return { bytes: buf, transfer: [buf.buffer] };
  }
  const copy = new Uint8Array(buf);
  return { bytes: copy, transfer: [copy.buffer] };
}

/** Creates a lazy, bounded pool of dedicated `ocr-worker.ts` threads. */
export function createOcrPool(opts: OcrPoolOptions): OcrPool {
  const defaultWorkers = cpus().length >= 4 ? 2 : 1;
  const maxWorkers = Math.max(1, opts.workerCount ?? defaultWorkers);
  const idleMs = opts.idleMs ?? 60_000;
  const intraThreads = defaultIntraOpThreads(maxWorkers);
  const allowSpinning = maxWorkers === 1;

  const slots: WorkerSlot[] = [];
  const recQueue: QueuedRec[] = [];
  const jobNumbers = new Map<string, number>();
  const cancelledJobs = new Set<string>();
  let nextReqId = 1;
  let nextJobNum = 1;
  let oriCursor = 0;
  let disposed = false;
  let disposePromise: Promise<void> | null = null;

  const numericJobId = (jobId: string): number => {
    let n = jobNumbers.get(jobId);
    if (n === undefined) {
      n = nextJobNum++;
      jobNumbers.set(jobId, n);
    }
    return n;
  };

  const clearIdleTimer = (slot: WorkerSlot) => {
    if (slot.idleTimer) {
      clearTimeout(slot.idleTimer);
      slot.idleTimer = null;
    }
  };

  const removeSlot = (slot: WorkerSlot, err?: Error) => {
    clearIdleTimer(slot);
    const idx = slots.indexOf(slot);
    if (idx >= 0) slots.splice(idx, 1);
    if (slot.pending.size) {
      const reason = err ?? new OcrCancelledError();
      for (const req of slot.pending.values()) req.reject(reason);
      slot.pending.clear();
    }
    slot.busyRec = false;
    slot.inFlightOri = 0;
  };

  /** Sends `{ type: "dispose", id }` and waits for the worker's ack (bounded) before terminating native ORT threads. */
  const gracefulTerminate = async (slot: WorkerSlot, timeoutMs = 10_000): Promise<void> => {
    const disposeId = nextReqId++;
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        slot.worker.off("message", onMsg);
        slot.worker.off("exit", done);
        slot.worker.off("error", done);
        resolve();
      };
      const onMsg = (msg: OcrWorkerResponse) => {
        if (msg && msg.id === disposeId) done();
      };
      const timer = setTimeout(done, timeoutMs);
      timer.unref?.();
      slot.worker.on("message", onMsg);
      slot.worker.once("exit", done);
      slot.worker.once("error", done);
      try {
        slot.worker.postMessage({ type: "dispose", id: disposeId } satisfies OcrWorkerRequest);
      } catch {
        done();
      }
    });
    await slot.worker.terminate().catch(() => {});
  };

  const scheduleWorkerIdle = (slot: WorkerSlot) => {
    clearIdleTimer(slot);
    if (idleMs <= 0 || disposed || slot.busyRec || slot.inFlightOri > 0) return;
    slot.idleTimer = setTimeout(() => {
      if (slot.busyRec || slot.inFlightOri > 0 || !slots.includes(slot)) return;
      removeSlot(slot);
      void gracefulTerminate(slot);
    }, idleMs);
    slot.idleTimer.unref?.();
  };

  const spawnWorker = (): WorkerSlot => {
    const workerData: OcrWorkerInitData = {
      ocrCache: opts.cachePath,
      idleMs,
      paddleOpts: { intraOpNumThreads: intraThreads, allowSpinning },
    };
    const worker = opts.createWorker
      ? opts.createWorker(workerData)
      : new Worker(opts.resolveWorkerUrl ? opts.resolveWorkerUrl() : new URL("./ocr-worker.ts", import.meta.url), {
          workerData,
          ...(opts.modelsDir ? { env: { ...process.env, PAPYRUS_OCR_MODELS: opts.modelsDir } } : {}),
        });

    const slot: WorkerSlot = {
      worker,
      busyRec: false,
      inFlightOri: 0,
      pending: new Map(),
      idleTimer: null,
    };

    worker.on("message", (msg: OcrWorkerResponse) => {
      const req = slot.pending.get(msg.id);
      if (req) {
        slot.pending.delete(msg.id);
        if (req.kind === "rec") slot.busyRec = false;
        else slot.inFlightOri = Math.max(0, slot.inFlightOri - 1);
        req.resolve(msg);
      } else {
        // Late response for an already-cancelled in-flight request: release slot capacity cleanly.
        if (slot.busyRec && ![...slot.pending.values()].some((p) => p.kind === "rec")) {
          slot.busyRec = false;
        }
      }
      pumpQueue();
      scheduleWorkerIdle(slot);
    });

    worker.on("error", (err) => {
      removeSlot(slot, err instanceof Error ? err : new Error(String(err)));
      pumpQueue();
    });

    worker.on("exit", (code) => {
      const err = code !== 0 && !disposed ? new Error(`OCR worker exited with code ${code}`) : undefined;
      removeSlot(slot, err);
      pumpQueue();
    });

    slots.push(slot);
    return slot;
  };

  const dispatchRec = (slot: WorkerSlot, item: QueuedRec) => {
    clearIdleTimer(slot);
    slot.busyRec = true;
    const id = nextReqId++;
    slot.pending.set(id, {
      id,
      jobId: item.jobId,
      kind: "rec",
      resolve: (res) => {
        if (cancelledJobs.has(item.jobId)) {
          item.reject(new OcrCancelledError());
          return;
        }
        if (!res.ok) {
          item.reject(res.cancelled ? new OcrCancelledError() : new Error(res.error));
          return;
        }
        item.resolve({ words: res.words ?? [], engine: item.engineLabel });
      },
      reject: item.reject,
    });
    slot.worker.postMessage({ ...item.request, id } satisfies OcrWorkerRequest, item.transfer);
  };

  const pumpQueue = () => {
    if (disposed) return;
    while (recQueue.length > 0) {
      // Drop any cancelled queued tasks immediately.
      if (cancelledJobs.has(recQueue[0].jobId)) {
        const dropped = recQueue.shift()!;
        dropped.reject(new OcrCancelledError());
        continue;
      }
      let target = slots.find((s) => !s.busyRec);
      if (!target && slots.length < maxWorkers) target = spawnWorker();
      if (!target) break;
      const item = recQueue.shift()!;
      dispatchRec(target, item);
    }
  };

  const pickOrientationSlot = (): WorkerSlot => {
    const idle = slots.find((s) => !s.busyRec && s.inFlightOri === 0);
    if (idle) return idle;
    if (slots.length === 0) return spawnWorker();
    // Orientation runs on an independent oriTail inside ocr-worker.ts, so any live worker serves it without stalling.
    const chosen = slots[oriCursor % slots.length];
    oriCursor++;
    return chosen;
  };

  const detectOrientation: OcrPool["detectOrientation"] = (jobId, rgb, w, h, uiLang = "pt", exclusive = false) => {
    if (disposed || cancelledJobs.has(jobId)) return Promise.reject(new OcrCancelledError());
    const slot = pickOrientationSlot();
    clearIdleTimer(slot);
    slot.inFlightOri++;
    const numJobId = numericJobId(jobId);
    const { bytes, transfer } = prepareTransfer(rgb, exclusive);
    const id = nextReqId++;

    return new Promise<OcrPoolOrientation>((resolve, reject) => {
      slot.pending.set(id, {
        id,
        jobId,
        kind: "ori",
        resolve: (res) => {
          if (cancelledJobs.has(jobId)) {
            reject(new OcrCancelledError());
            return;
          }
          if (!res.ok) {
            reject(res.cancelled ? new OcrCancelledError() : new Error(res.error));
            return;
          }
          const ori = res.orientation ?? { angle: 0 as QuarterTurn, fixCwDeg: 0 as QuarterTurn, confidence: 1 };
          resolve({ angle: ori.angle, fixCwDeg: ori.fixCwDeg, confidence: ori.confidence });
        },
        reject,
      });
      slot.worker.postMessage(
        {
          type: "detectOrientation",
          id,
          jobId: numJobId,
          buf: bytes,
          width: w,
          height: h,
          comps: 3,
          langs: "por",
          quality: "neural",
          uiLang,
          slot: "main",
        } satisfies OcrWorkerRequest,
        transfer,
      );
    });
  };

  const recognizeRgb: OcrPool["recognizeRgb"] = (jobId, pixels, w, h, comps, recOpts) => {
    if (disposed || cancelledJobs.has(jobId)) return Promise.reject(new OcrCancelledError());
    const numJobId = numericJobId(jobId);
    const { bytes, transfer } = prepareTransfer(pixels, !!recOpts.exclusive);

    return new Promise<OcrPoolRecognition>((resolve, reject) => {
      recQueue.push({
        jobId,
        numJobId,
        request: {
          type: "recognize",
          jobId: numJobId,
          buf: bytes,
          width: w,
          height: h,
          comps,
          langs: recOpts.lang,
          // Raw RGB/Gray recognition always routes through PaddleOCR neural sessions.
          quality: "neural",
          uiLang: recOpts.uiLang ?? "pt",
          slot: recOpts.slot ?? "main",
        },
        transfer,
        engineLabel: "paddle",
        resolve,
        reject,
      });
      pumpQueue();
    });
  };

  const recognizePng: OcrPool["recognizePng"] = (jobId, png, recOpts) => {
    if (disposed || cancelledJobs.has(jobId)) return Promise.reject(new OcrCancelledError());
    const numJobId = numericJobId(jobId);
    const { bytes, transfer } = prepareTransfer(png, !!recOpts.exclusive);
    const engineLabel = recOpts.quality === "neural" ? "paddle" : "tesseract";

    return new Promise<OcrPoolRecognition>((resolve, reject) => {
      recQueue.push({
        jobId,
        numJobId,
        request: {
          type: "recognize",
          jobId: numJobId,
          png: bytes,
          langs: recOpts.lang,
          quality: recOpts.quality,
          uiLang: recOpts.uiLang ?? "pt",
          slot: recOpts.slot ?? "main",
        },
        transfer,
        engineLabel,
        resolve,
        reject,
      });
      pumpQueue();
    });
  };

  const cancel = (jobId: string): void => {
    cancelledJobs.add(jobId);
    const numJobId = jobNumbers.get(jobId);

    // 1. Immediately reject all queued items for this jobId.
    for (let i = recQueue.length - 1; i >= 0; i--) {
      if (recQueue[i].jobId === jobId) {
        const [dropped] = recQueue.splice(i, 1);
        dropped.reject(new OcrCancelledError());
      }
    }

    // 2. Broadcast cancel to all active workers and immediately reject in-flight callers.
    for (const slot of slots) {
      if (numJobId !== undefined) {
        slot.worker.postMessage({ type: "cancel", jobId: numJobId } satisfies OcrWorkerRequest);
      }
      for (const [id, req] of slot.pending) {
        if (req.jobId === jobId) {
          slot.pending.delete(id);
          if (req.kind === "ori") slot.inFlightOri = Math.max(0, slot.inFlightOri - 1);
          req.reject(new OcrCancelledError());
        }
      }
    }
  };

  const dispose = (): Promise<void> => {
    if (disposePromise) return disposePromise;
    disposed = true;
    while (recQueue.length > 0) recQueue.shift()!.reject(new OcrCancelledError());
    const live = [...slots];
    const activeJobNums = [...jobNumbers.values()];
    for (const slot of live) {
      // Cancel all tracked jobs first so any in-flight ONNX recognition stops at the next batch boundary.
      for (const numJobId of activeJobNums) {
        try {
          slot.worker.postMessage({ type: "cancel", jobId: numJobId } satisfies OcrWorkerRequest);
        } catch {
          /* ignore if worker already closed */
        }
      }
      removeSlot(slot, new OcrCancelledError());
    }
    disposePromise = Promise.all(live.map((slot) => gracefulTerminate(slot))).then(() => {
      jobNumbers.clear();
      cancelledJobs.clear();
    });
    return disposePromise;
  };

  const stats = (): OcrPoolStats => ({
    activeWorkers: slots.length,
    queuedJobs: recQueue.length,
  });

  return { detectOrientation, recognizeRgb, recognizePng, cancel, dispose, stats };
}
