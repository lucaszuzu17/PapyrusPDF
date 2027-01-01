import { join } from "node:path";
import { app, ipcMain } from "electron";
import type { EngineCallMeta } from "../preload/index.ts";
import { checkEngineCall, type EngineCaller, type EngineRefusal } from "../shared/engine-actions.ts";
import type { I18nKey } from "../shared/i18n.ts";
import createEngineWorker from "./engine-worker.ts?nodeWorker";
import { curLang, mt, state } from "./main-state.ts";
import ocrWorkerPath from "./ocr-worker.ts?modulePath";
import { pathAuth } from "./path-auth.ts";
import { isFromMainWindow } from "./window.ts";

// ---------- engine thread ----------
let worker: ReturnType<typeof createEngineWorker> | null = null;
let seq = 0;
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
/** What the engine thread posts back: a progress event, or the reply to call `id` (a result, a refusal or an error). */
type WorkerMessage = {
  event?: string;
  data?: unknown;
  id: number;
  result?: unknown;
  refused?: EngineRefusal;
  error?: string;
};
const REFUSAL_MESSAGES: Record<EngineRefusal, I18nKey> = {
  unknownAction: "main.engineUnknownAction",
  mainOnly: "main.engineMainOnly",
  badArguments: "main.engineBadArguments",
};
const refusalError = (refused: EngineRefusal) => new Error(mt(REFUSAL_MESSAGES[refused]));
// If the engine thread crashes, whoever was waiting for an answer is told (instead of spinning forever).
let engineDead: string | null = null;
let stopPromise: Promise<void> | null = null;
const engineFailed = (why: unknown) => {
  if (why) console.error("[engine]", why);
  engineDead = mt("main.engineDead");
  for (const w of waiting.values()) w.reject(new Error(engineDead));
  waiting.clear();
};

const ALLOWED_PRIORITIES = new Set(["urgent", "interactive", "normal", "background"]);
const TRANSFERABLE_RENDERER_BYTE_METHODS = new Set(["open", "reopen", "insertFromPdf"]);

function sanitizeMeta(raw: unknown): EngineCallMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as { priority?: unknown; cancelKey?: unknown };
  const out: EngineCallMeta = {};
  if (typeof obj.priority === "string" && ALLOWED_PRIORITIES.has(obj.priority)) {
    out.priority = obj.priority as EngineCallMeta["priority"];
  }
  if (typeof obj.cancelKey === "string" && obj.cancelKey.length > 0 && obj.cancelKey.length <= 128) {
    out.cancelKey = obj.cancelKey;
  }
  return out.priority !== undefined || out.cancelKey !== undefined ? out : undefined;
}

/** Enforces user-chosen path authorization for renderer-invoked engine actions that read/write disk paths. */
function checkEnginePathAuth(method: string, args: unknown[]): boolean {
  switch (method) {
    case "saveDocx":
    case "saveText":
    case "saveCsv":
    case "saveCommentsSummary":
    case "exportImages":
      return pathAuth.isAllowed(args[0], "write");
    case "batchProcess": {
      const inputs = Array.isArray(args[0]) ? args[0] : [];
      return inputs.every((p) => pathAuth.isAllowed(p, "read")) && pathAuth.isAllowed(args[1], "write");
    }
    default:
      return true;
  }
}

/** Starts the engine thread (only in the first instance of the app). */
export function startEngine(first: boolean): void {
  worker = first
    ? createEngineWorker({
        workerData: {
          ocrCache: join(app.getPath("userData"), "ocr-cache"),
          ocrWorkerPath,
        },
      })
    : null;
  worker?.on("message", (msg: WorkerMessage) => {
    if (msg.event) {
      state.win?.webContents.send(msg.event, msg.data);
      return;
    }
    const w = waiting.get(msg.id);
    if (!w) return;
    waiting.delete(msg.id);
    if (msg.refused) w.reject(refusalError(msg.refused));
    else if (msg.error) w.reject(new Error(msg.error));
    else w.resolve(msg.result);
  });
  worker?.on("error", engineFailed);
  worker?.on("exit", () => engineFailed(null));
}
/**
 * Gracefully shuts down the engine worker (cancelling OCR and letting child ONNX workers release
 * native resources cleanly) with a bounded fallback timeout before terminating the thread.
 */
export function stopEngine(timeoutMs = 10_000): Promise<void> {
  if (stopPromise) return stopPromise;
  const active = worker;
  if (!active) return Promise.resolve();
  stopPromise = (async () => {
    try {
      if (!engineDead) {
        const id = ++seq;
        const ack = new Promise<void>((resolve) => {
          waiting.set(id, {
            resolve: () => resolve(),
            reject: () => resolve(),
          });
        });
        let timer: ReturnType<typeof setTimeout> | null = null;
        const fallback = new Promise<void>((resolve) => {
          timer = setTimeout(resolve, Math.max(0, timeoutMs));
          timer.unref?.();
        });
        try {
          active.postMessage({ type: "shutdown", id });
          await Promise.race([ack, fallback]);
        } catch {
          /* worker already closed */
        } finally {
          if (timer) clearTimeout(timer);
          waiting.delete(id);
        }
      }
    } finally {
      worker = null;
      await active.terminate().catch(() => {});
    }
  })();
  return stopPromise;
}

/** Cancels any queued or in-flight engine call tagged with `cancelKey`. */
export function cancelEngineKey(cancelKey: string): void {
  if (!worker || engineDead) return;
  worker.postMessage({ type: "cancelKey", cancelKey });
}

/**
 * Asks the engine thread, which checks the call against the allowed-action list; `caller` is who asked. Every
 * message carries the app's language, so a change of language applies from the next action on (ADR-009).
 */
export const callEngine = (
  method: string,
  args: unknown[],
  doc = state.activeDoc,
  caller: EngineCaller = "main",
  meta?: EngineCallMeta,
) =>
  new Promise<unknown>((resolve, reject) => {
    if (!worker) return reject(new Error(mt("main.engineUnavailable")));
    if (engineDead) return reject(new Error(engineDead));
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    const transfer: ArrayBuffer[] = [];
    // Renderer IPC deserialization hands main an exclusive buffer copy; transfer it zero-copy to the worker.
    if (caller === "renderer" && TRANSFERABLE_RENDERER_BYTE_METHODS.has(method)) {
      const bytes = args[0];
      if (
        bytes instanceof Uint8Array &&
        bytes.buffer instanceof ArrayBuffer &&
        bytes.byteOffset === 0 &&
        bytes.byteLength === bytes.buffer.byteLength
      ) {
        transfer.push(bytes.buffer);
      }
    }
    worker.postMessage({ id, doc, caller, lang: curLang(), method, args, meta }, transfer);
  });

/** A tab's document number, as the user interface counts them. */
const isDocId = (doc: unknown): doc is number => Number.isSafeInteger(doc) && (doc as number) >= 0;

export function registerEngineChannel(): void {
  // The same check the worker makes, here already for what the user interface asks: a main-only action,
  // an unknown one or a malformed call never reaches the worker.
  ipcMain.handle("engine", (e, doc: unknown, method: string, args: unknown[], meta?: unknown) => {
    if (!isFromMainWindow(e)) throw refusalError("badArguments");
    const refused = isDocId(doc) ? checkEngineCall(method, args, "renderer") : "badArguments";
    if (refused) throw refusalError(refused);
    if (!checkEnginePathAuth(method, args)) throw new Error(mt("main.badPath"));
    return callEngine(method, args, doc as number, "renderer", sanitizeMeta(meta));
  });

  ipcMain.handle("engine-cancel-key", (e, cancelKey: unknown) => {
    if (!isFromMainWindow(e)) return;
    if (typeof cancelKey === "string" && cancelKey.length > 0 && cancelKey.length <= 128) {
      cancelEngineKey(cancelKey);
    }
  });
}
