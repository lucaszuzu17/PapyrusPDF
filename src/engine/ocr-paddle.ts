// 100% offline neural OCR engine based on PaddleOCR (PP-OCRv4 Det + PP-OCRv5 Latin Rec + PP-LCNet DocOri)
// running locally through onnxruntime-node + MuPDF (no cloud, no OpenCV, Apache-2.0).
// onnxruntime-node is loaded lazily on first OCR run so reading PDFs pays zero import time or RAM.
import { existsSync, readFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as mupdf from "mupdf";
import type * as Ort from "onnxruntime-node";
import { translate, type UiLang } from "../shared/i18n.ts";
import type { OcrWord, Recognizer } from "./core.ts";
import {
  buildDetTensorData,
  buildOriTensorData,
  createDetScratch,
  createRecScratch,
  decodeCtcToWords,
  extractTextBoxes,
  fillRecBatchTensorData,
  planRecBatches,
  REC_HEIGHT,
  resetDetScratch,
  resetRecScratch,
  softmax4,
} from "./ocr-paddle-ops.ts";
import type { QuarterTurn } from "./ocr-prep.ts";

export class OcrCancelledError extends Error {
  constructor(message = "") {
    super(message);
    this.name = "OcrCancelledError";
  }
}

export function isOcrCancelled(err: unknown): err is OcrCancelledError {
  return err instanceof OcrCancelledError || (err instanceof Error && err.name === "OcrCancelledError");
}

let ortModule: typeof Ort | null = null;
let ortPromise: Promise<typeof Ort> | null = null;

/** Lazily imports onnxruntime-node once and silences non-error ORT diagnostic warnings. */
async function loadOrt(): Promise<typeof Ort> {
  if (ortModule) return ortModule;
  if (!ortPromise) {
    ortPromise = import("onnxruntime-node").then((mod) => {
      try {
        mod.env.logLevel = "error";
      } catch {
        /* ignore if env is frozen */
      }
      ortModule = mod;
      return mod;
    });
  }
  return ortPromise;
}

/** Whether onnxruntime-node has been imported in this process (used by lazy-loading tests). */
export function isOrtLoaded(): boolean {
  return ortModule !== null;
}

export interface PaddleModelPaths {
  dir: string;
  det: string;
  rec: string;
  dict: string;
  docOri: string;
}

/** Finds the models/ocr folder in dev, in the Node tests and in the packaged Electron build. */
export function resolvePaddleModels(explicitDir?: string): PaddleModelPaths | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    explicitDir,
    process.env.PAPYRUS_OCR_MODELS,
    process.env.PAPIRO_OCR_MODELS, // the name up to 1.0.2
    (process as { resourcesPath?: string }).resourcesPath
      ? join((process as { resourcesPath?: string }).resourcesPath!, "models", "ocr")
      : undefined,
    resolve(here, "../../models/ocr"),
    resolve(here, "../../../models/ocr"),
    resolve(process.cwd(), "models/ocr"),
  ].filter((p): p is string => !!p);

  for (const dir of candidates) {
    const det = join(dir, "det.onnx");
    const rec = join(dir, "rec_latin.onnx");
    const dict = join(dir, "dict_latin.txt");
    const docOri = join(dir, "doc_ori.onnx");
    if (existsSync(det) && existsSync(rec) && existsSync(dict)) {
      return { dir, det, rec, dict, docOri };
    }
  }
  return null;
}

export function isPaddleAvailable(explicitDir?: string): boolean {
  return resolvePaddleModels(explicitDir) !== null;
}

export interface OrientationResult {
  /** Detected angle of the page content (0, 90, 180 or 270 degrees). */
  angle: QuarterTurn;
  /** Clockwise rotation needed to set the page upright. */
  fixCwDeg: QuarterTurn;
  confidence: number;
}

export interface PaddleEngineOptions {
  /** Intra-op CPU threads per session (defaults to a balanced fraction of logical CPUs). */
  intraOpNumThreads?: number;
  /** Execution provider override (`"cpu"` default; `"dml"` opt-in with automatic CPU fallback). */
  executionProvider?: "cpu" | "dml";
  /** Allow ORT intra-op threads to busy-spin between ops (set false when running parallel OCR workers). */
  allowSpinning?: boolean;
}

export interface PaddleEngine {
  recognize: Recognizer;
  recognizeRgb: (
    rgb: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    comps?: number,
    isCancelled?: () => boolean,
  ) => Promise<OcrWord[]>;
  detectOrientation: (
    rgb: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    comps?: number,
  ) => Promise<OrientationResult>;
  executionProvider: "cpu" | "dml";
  dispose: () => Promise<void>;
}

/** Picks an intra-op thread count that maximizes CPU ONNX throughput without oversubscribing HT cores. */
export function defaultIntraOpThreads(workerCount = 1): number {
  const logical = Math.max(1, cpus().length);
  if (workerCount <= 1) {
    if (logical <= 2) return 1;
    if (logical <= 4) return logical - 1;
    return Math.min(12, Math.floor(logical * 0.75));
  }
  return Math.max(1, Math.min(6, Math.floor((logical * 0.75) / workerCount)));
}

function buildSessionOptions(
  provider: "cpu" | "dml",
  intraOpNumThreads: number,
  allowSpinning: boolean,
): Ort.InferenceSession.SessionOptions {
  const extra = allowSpinning ? undefined : { session: { intra_op: { allow_spinning: "0" } } };
  return {
    executionProviders: provider === "dml" ? ["dml", "cpu"] : ["cpu"],
    graphOptimizationLevel: "all",
    executionMode: "sequential",
    intraOpNumThreads,
    interOpNumThreads: 1,
    enableCpuMemArena: true,
    enableMemPattern: true,
    logSeverityLevel: 3,
    ...(extra ? { extra } : {}),
  };
}

/** Loads the local ONNX sessions (Det + Latin Rec + optional DocOri) in a single reusable instance. */
export async function createPaddleEngine(
  explicitDir?: string,
  uiLang: UiLang = "pt",
  options: PaddleEngineOptions = {},
): Promise<PaddleEngine> {
  const paths = resolvePaddleModels(explicitDir);
  if (!paths) throw new Error(translate(uiLang, "engine.ocrModelsMissing"));

  const ort = await loadOrt();
  const requestedEp = options.executionProvider ?? (process.env.PAPYRUS_OCR_EP === "dml" ? "dml" : "cpu");
  const intraThreads = options.intraOpNumThreads ?? defaultIntraOpThreads(1);
  const allowSpinning = options.allowSpinning ?? true;

  let activeEp: "cpu" | "dml" = requestedEp;
  const createSessions = async (ep: "cpu" | "dml") => {
    const sessOpts = buildSessionOptions(ep, intraThreads, allowSpinning);
    const oriOpts = buildSessionOptions("cpu", Math.min(4, intraThreads), allowSpinning);
    return Promise.all([
      ort.InferenceSession.create(paths.det, sessOpts),
      ort.InferenceSession.create(paths.rec, sessOpts),
      existsSync(paths.docOri) ? ort.InferenceSession.create(paths.docOri, oriOpts) : Promise.resolve(null),
    ]);
  };

  let detSession: Ort.InferenceSession;
  let recSession: Ort.InferenceSession;
  let oriSession: Ort.InferenceSession | null;
  try {
    [detSession, recSession, oriSession] = await createSessions(requestedEp);
  } catch {
    if (requestedEp === "cpu") throw new Error(translate(uiLang, "engine.ocrModelsMissing"));
    activeEp = "cpu";
    [detSession, recSession, oriSession] = await createSessions("cpu");
  }

  // CTC dictionary: index 0 = blank, indexes 1..N = lines of dict_latin.txt, index N+1 = space (" ").
  const rawLines = readFileSync(paths.dict, "utf8").split(/\r?\n/);
  while (rawLines.length && rawLines[rawLines.length - 1] === "") rawLines.pop();
  const dict: string[] = ["", ...rawLines, " "];

  const detScratch = createDetScratch();
  const recScratch = createRecScratch();
  let disposed = false;

  const detectOrientation = async (
    rgb: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    comps = 3,
  ): Promise<OrientationResult> => {
    if (!oriSession || disposed) return { angle: 0, fixCwDeg: 0, confidence: 1 };
    const data = buildOriTensorData(rgb, width, height, comps);
    const tensor = new ort.Tensor("float32", data, [1, 3, 224, 224]);
    const out = await oriSession.run({ [oriSession.inputNames[0]]: tensor });
    const logits = out[oriSession.outputNames[0]].data as Float32Array;
    const probs = softmax4(logits);
    let best = 0;
    for (let i = 1; i < 4; i++) if (probs[i] > probs[best]) best = i;
    const angles: QuarterTurn[] = [0, 90, 180, 270];
    const angle = angles[best];
    // PaddleX convention: 0=0°, 1=90° CW -> fix 270° CW, 2=180° -> fix 180°, 3=270° CW -> fix 90° CW.
    const fixCwDeg = ((360 - angle) % 360) as QuarterTurn;
    return { angle, fixCwDeg, confidence: probs[best] };
  };

  const recognizeRgb = async (
    rgb: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    comps = 3,
    isCancelled?: () => boolean,
  ): Promise<OcrWord[]> => {
    if (width < 8 || height < 8) return [];
    if (isCancelled?.()) throw new OcrCancelledError();

    const detInput = buildDetTensorData(rgb, width, height, comps, detScratch);
    const detTensor = new ort.Tensor("float32", detInput.data, [1, 3, detInput.dstH, detInput.dstW]);
    const detOut = await detSession.run({ [detSession.inputNames[0]]: detTensor });
    if (isCancelled?.()) throw new OcrCancelledError();

    const prob = detOut[detSession.outputNames[0]].data as Float32Array;
    const boxes = extractTextBoxes(
      prob,
      detInput.dstW,
      detInput.dstH,
      width,
      height,
      detInput.scaleX,
      detInput.scaleY,
      detScratch,
    );
    if (!boxes.length) return [];

    const batches = planRecBatches(boxes);
    const perBoxWords: OcrWord[][] = new Array(boxes.length);

    for (const batch of batches) {
      if (isCancelled?.()) throw new OcrCancelledError();
      const recInput = fillRecBatchTensorData(rgb, width, height, comps, batch, recScratch);
      const recTensor = new ort.Tensor("float32", recInput.data, [recInput.batchSize, 3, REC_HEIGHT, recInput.maxW]);
      const recOut = await recSession.run({ [recSession.inputNames[0]]: recTensor });
      const outTensor = recOut[recSession.outputNames[0]];
      const [outB, seqLen, numClasses] = outTensor.dims;
      const logits = outTensor.data as Float32Array;

      for (let bi = 0; bi < outB; bi++) {
        const { box, origIdx, targetW } = batch.items[bi];
        const validSteps = Math.max(1, Math.min(seqLen, Math.round((targetW / batch.maxW) * seqLen)));
        perBoxWords[origIdx] = decodeCtcToWords(logits, bi, seqLen, validSteps, numClasses, dict, box);
      }
    }

    return perBoxWords.flat();
  };

  const recognize: Recognizer = async (png: Uint8Array) => {
    const img = new mupdf.Image(png);
    const pix = img.toPixmap();
    try {
      const w = pix.getWidth();
      const h = pix.getHeight();
      const comps = pix.getNumberOfComponents();
      const pixels = pix.getPixels();
      return await recognizeRgb(pixels, w, h, comps);
    } finally {
      pix.destroy();
      img.destroy();
    }
  };

  const dispose = async () => {
    if (disposed) return;
    disposed = true;
    resetDetScratch(detScratch);
    resetRecScratch(recScratch);
    await Promise.all([
      detSession.release().catch(() => {}),
      recSession.release().catch(() => {}),
      oriSession ? oriSession.release().catch(() => {}) : Promise.resolve(),
    ]);
  };

  return { recognize, recognizeRgb, detectOrientation, executionProvider: activeEp, dispose };
}
