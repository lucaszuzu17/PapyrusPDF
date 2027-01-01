// The allowed engine actions (ADR-002, FR6.5): the one list of what may be called on the engine worker,
// with a basic check of each argument. The worker refuses every other name and every call that fails a check.
// To add an action: write the `PdfEngine` method (or the worker's own action, see `WorkerActions`) and one
// entry in `ENGINE_ACTIONS`; a public method that must not be callable goes in `EXCLUDED_ENGINE_METHODS`.
// The type check fails while a public method is in neither list.
// Engine types only: no engine code is loaded from here, and the renderer imports only types from this file.

import type { ImagePageOptions, MarginPos, PdfEngine } from "../engine/core.ts";
import type {
  AnnotKind,
  BatchAction,
  BatchResult,
  DocInfo,
  NewFieldKind,
  OptimizeOptions,
  PageLabelStyle,
  RedactPatternId,
} from "../engine/types.ts";

// ---------- argument checks ----------

type ArgCheck = (value: unknown) => boolean;

const isString: ArgCheck = (value) => typeof value === "string";
const isBoolean: ArgCheck = (value) => typeof value === "boolean";
const isFiniteNumber: ArgCheck = (value) => typeof value === "number" && Number.isFinite(value);
const isPositive: ArgCheck = (value) => typeof value === "number" && Number.isFinite(value) && value > 0;
// Pre-allocation upper bounds mirroring src/engine/render-limits.ts (no runtime engine import in src/shared).
const MAX_RENDER_SCALE = 32;
const MAX_DPI = 1200;
const MAX_RASTERIZE_DPI = 600;
const isBoundedPositive =
  (max: number): ArgCheck =>
  (value) =>
    isPositive(value) && (value as number) <= max;
const isRenderScale = isBoundedPositive(MAX_RENDER_SCALE);
const isDpi = isBoundedPositive(MAX_DPI);
const isRasterizeDpi: ArgCheck = (value) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_RASTERIZE_DPI;
/** A page number (from 0), an object id or a position: a whole number, not negative. */
const isIndex: ArgCheck = (value) => Number.isSafeInteger(value) && (value as number) >= 0;
/** Where pages are inserted: a position, or -1 for the end. */
const isInsertPosition: ArgCheck = (value) => value === -1 || isIndex(value);
const isCount: ArgCheck = (value) => Number.isSafeInteger(value) && (value as number) >= 1;
const isBytes: ArgCheck = (value) => value instanceof Uint8Array;
const isObject: ArgCheck = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
/** A plain file name: no folder separators and no NUL character. */
const isFileName: ArgCheck = (value) => typeof value === "string" && value !== "" && !/[\\/\0]/.test(value);

const optional =
  (check: ArgCheck): ArgCheck =>
  (value) =>
    value === undefined || check(value);
const listOf =
  (check: ArgCheck): ArgCheck =>
  (value) =>
    Array.isArray(value) && value.every(check);
const numbers =
  (length: number): ArgCheck =>
  (value) =>
    Array.isArray(value) && value.length === length && value.every(isFiniteNumber);
/** An object whose named fields pass their checks; its other fields are not looked at. */
const shape =
  (fields: Record<string, ArgCheck>): ArgCheck =>
  (value) =>
    isObject(value) &&
    Object.entries(fields).every(([name, check]) =>
      check(Object.hasOwn(value as object, name) ? (value as Record<string, unknown>)[name] : undefined),
    );
/** One of a closed set of words. `values` names every member of the type, so the two cannot drift apart. */
const oneOf =
  <T extends string>(values: Record<T, true>): ArgCheck =>
  (value) =>
    typeof value === "string" && Object.hasOwn(values, value);

const isPages = listOf(isIndex);
const isRect = numbers(4);
const isPoint = numbers(2);
const isColor = numbers(3);

/** `C:\folder\file` or `C:/folder/file`. */
const DRIVE_PATH = /^[A-Za-z]:[\\/]/;
/** `\\server\share`: a network share. `\\.\` (a device) and `\\?\` do not match. */
const NETWORK_PATH = /^[\\/]{2}[^\\/.?][^\\/]*[\\/]+[^\\/]/;
/** The long spelling of the two above: `\\?\C:\...` and `\\?\UNC\server\share`. */
const LONG_PATH = /^\\\\\?\\(?:[A-Za-z]:\\|UNC\\[^\\/.?][^\\/]*\\[^\\/])/i;

/** A full Windows path to a file or folder: on a drive or a network share, never a device, with no NUL. */
export function isAbsoluteFilePath(value: unknown): value is string {
  if (typeof value !== "string" || value.includes("\0")) return false;
  return DRIVE_PATH.test(value) || NETWORK_PATH.test(value) || LONG_PATH.test(value);
}

const isAnnotKind = oneOf<AnnotKind>({
  Highlight: true,
  Underline: true,
  StrikeOut: true,
  Squiggly: true,
  Text: true,
  FreeText: true,
  Ink: true,
  Square: true,
  Circle: true,
  Line: true,
  Stamp: true,
  Redact: true,
});
const isMarginPos = oneOf<MarginPos>({ tl: true, tc: true, tr: true, bl: true, bc: true, br: true });
const isFieldKind = oneOf<NewFieldKind>({ text: true, checkbox: true, combobox: true, signature: true });
const isLabelStyle = oneOf<PageLabelStyle>({ D: true, R: true, r: true, A: true, a: true, none: true });
const isRedactPattern = oneOf<RedactPatternId>({
  cpf: true,
  cnpj: true,
  email: true,
  phone: true,
  cep: true,
  rg: true,
  card: true,
});
const isCompressLevel = oneOf<"light" | "medium" | "strong">({ light: true, medium: true, strong: true });
const isOptimizeLevel = oneOf<OptimizeOptions["level"]>({ none: true, light: true, medium: true, strong: true });
const isPaperName = oneOf<"A4" | "Letter">({ A4: true, Letter: true });
const isImagePage = oneOf<NonNullable<ImagePageOptions["page"]>>({ A4: true, Letter: true, image: true });
const isImageFormat = oneOf<"png" | "jpg">({ png: true, jpg: true });
const isCommentsFormat = oneOf<"md" | "csv" | "pdf">({ md: true, csv: true, pdf: true });
const isOcrQuality = oneOf<"neural" | "best" | "fast">({ neural: true, best: true, fast: true });
const isBatchKind = oneOf<BatchAction["kind"]>({
  compress: true,
  watermark: true,
  number: true,
  bates: true,
  normalize: true,
  sanitize: true,
  flatten: true,
  redactPatterns: true,
  ocr: true,
});

const isBatchAction = shape({ kind: isBatchKind });
const isImageOptions = shape({ page: optional(isImagePage) });
const isLinkTarget: ArgCheck = (value) => shape({ page: isIndex })(value) || shape({ uri: isString })(value);

// ---------- the list ----------

/** Who asks: the user interface, or the main process itself (which may ask for anything on the list). */
export type EngineCaller = "renderer" | "main";

interface EngineAction<C extends EngineCaller> {
  /** The least trusted caller that may ask for it: a `main` action is refused when the renderer asks. */
  readonly caller: C;
  readonly args: readonly ArgCheck[];
}

/** An action the user interface may call. */
const action = (...args: ArgCheck[]): EngineAction<"renderer"> => ({ caller: "renderer", args });
/** An action only the main process may call. */
const mainAction = (...args: ArgCheck[]): EngineAction<"main"> => ({ caller: "main", args });

/** A page prepared for printing: one SVG or PNG file in the folder `printFiles` was given. */
export interface PrintSheetInfo {
  name: string;
  w: number;
  h: number;
  wMm: number;
  hMm: number;
  pageIndex: number;
  vector: boolean;
}

/** The actions the worker adds to the `PdfEngine` methods (OCR, files, progress); see engine-worker.ts. */
export interface WorkerActions {
  dispose(): boolean;
  scannedPages(): number[];
  ocrPages(
    pages: number[],
    dpi?: number,
    langs?: string,
    quality?: "neural" | "best" | "fast",
    cleanup?: boolean,
  ): { words: number; deskewed: number; enhanced: number; oriented: number; info: DocInfo; cancelled?: boolean };
  cancelOcr(): boolean;
  exportImages(dir: string, base: string, pages: number[], dpi: number, format: "png" | "jpg"): string[];
  saveDocx(path: string): number;
  saveText(path: string): number;
  saveCsv(path: string): number;
  saveCommentsSummary(path: string, format: "md" | "csv" | "pdf"): number;
  batchProcess(
    paths: string[],
    outDir: string,
    actionOrActions: BatchAction | BatchAction[],
    processedSuffix?: string,
  ): BatchResult;
  printFiles(
    dir: string,
    dpi: number,
    pages?: number[],
    opts?: { forceImage?: boolean; autoRotate?: boolean; includeAnnots?: boolean; grayscale?: boolean },
  ): PrintSheetInfo[];
  writeRecoveryDraft(tmpPath: string, maxBytes?: number): { status: "saved" | "too-large"; bytes: number };
}

export const ENGINE_ACTIONS = {
  // document
  open: action(isBytes, optional(isString), optional(isString)),
  needsPassword: action(),
  unlock: action(isString),
  cancelOpen: action(),
  reopen: action(isBytes, isString, optional(isString)),
  markModified: action(),
  info: action(),
  save: action(),
  saveMode: action(),
  hasSignatures: action(),
  peekBytes: action(),
  draftBytes: action(),
  setTitle: action(isString),
  undo: action(),
  redo: action(),
  dispose: action(),
  // view and search
  render: action(isIndex, isRenderScale),
  pageText: action(isIndex),
  search: action(isString),
  layers: action(),
  setLayerVisibility: action(isIndex, isBoolean),
  links: action(isIndex),
  addLink: action(isIndex, isRect, isLinkTarget),
  deleteLink: action(isIndex, isIndex),
  // annotations and redaction
  annotations: action(isIndex),
  allAnnotations: action(),
  addAnnotation: action(isIndex, shape({ kind: isAnnotKind }), optional(isString)),
  deleteAnnotation: action(isIndex, isIndex),
  setAnnotationContents: action(isIndex, isIndex, isString),
  applyRedactions: action(isIndex),
  applyAllRedactions: action(),
  redactByPatterns: action(
    shape({
      patterns: listOf(isRedactPattern),
      customQuery: optional(isString),
      isRegex: optional(isBoolean),
      overlayText: optional(isString),
      pages: optional(isPages),
    }),
  ),
  commentsSummary: action(),
  exportCommentsSummary: action(isCommentsFormat),
  saveCommentsSummary: action(isAbsoluteFilePath, isCommentsFormat),
  // forms
  fields: action(isIndex),
  setField: action(isIndex, isIndex, (value) => isString(value) || isBoolean(value)),
  createField: action(shape({ page: isIndex, kind: isFieldKind, name: isString, rect: isRect })),
  deleteField: action(isIndex, isIndex),
  autoDetectFields: action(isIndex),
  // pages
  rotatePages: action(isPages, isFiniteNumber),
  deletePages: action(isPages),
  reorderPages: action(isPages),
  insertBlankPage: action(isIndex, optional(isPoint)),
  insertFromPdf: action(isBytes, isInsertPosition),
  extractPages: action(isPages),
  split: action(isCount),
  cropPages: action(
    isPages,
    shape({ top: isFiniteNumber, right: isFiniteNumber, bottom: isFiniteNumber, left: isFiniteNumber }),
  ),
  normalizePageSizes: action(isPages, isPaperName),
  // text and content
  editText: action(
    shape({
      page: isIndex,
      area: isRect,
      areas: optional(listOf(isRect)),
      text: isString,
      origin: isPoint,
      size: isFiniteNumber,
      color: isColor,
      font: isString,
    }),
  ),
  replaceText: action(isString, isString, optional(shape({ page: optional(isIndex), matchCase: optional(isBoolean) }))),
  addImageToPage: action(isIndex, isRect, isBytes),
  addHeaderFooter: action(
    shape({ items: listOf(shape({ pos: isMarginPos, text: isString })), pages: optional(isPages) }),
  ),
  addWatermark: action(shape({ text: isString, pages: optional(isPages) })),
  removeWatermarks: action(),
  addBatesNumbering: action(
    shape({ startNumber: isFiniteNumber, pos: optional(isMarginPos), pages: optional(isPages) }),
  ),
  setPageLabelRules: action(listOf(shape({ startPage: isIndex, style: isLabelStyle }))),
  clearPageLabels: action(),
  setOutline: action(listOf(isObject)),
  autoOutline: action(),
  flatten: action(),
  // images
  imagesToPdf: action(listOf(isBytes), optional(isImageOptions), optional(isString)),
  insertImages: action(listOf(isBytes), isInsertPosition, optional(isImageOptions)),
  pageImage: action(isIndex, isDpi, isImageFormat),
  exportImages: action(isAbsoluteFilePath, isFileName, isPages, isDpi, isImageFormat),
  // attachments
  attachments: action(),
  getAttachmentData: action(isString),
  addAttachment: action(isString, isBytes, optional(isString)),
  deleteAttachment: action(isString),
  // protection and signatures
  exportProtected: action(
    shape({
      userPassword: optional(isString),
      ownerPassword: optional(isString),
      permissions: shape({ print: isBoolean, copy: isBoolean, edit: isBoolean, annotate: isBoolean }),
      recipient: optional(isString),
      imageOnly: optional(isRasterizeDpi),
    }),
  ),
  exportUnprotected: action(),
  sanitizeMetadata: action(),
  inspectPfx: action(isBytes, isString),
  signDigital: action(
    shape({
      pfxBytes: isBytes,
      password: isString,
      visible: optional(shape({ page: isIndex, rect: isRect })),
    }),
  ),
  verifySignatures: action(optional(isBytes)),
  // size, compare, export
  auditSpace: action(),
  exportCompressed: action(isCompressLevel),
  exportOptimized: action(shape({ level: isOptimizeLevel })),
  comparePdf: action(isBytes, optional(isString)),
  saveDocx: action(isAbsoluteFilePath),
  saveText: action(isAbsoluteFilePath),
  saveCsv: action(isAbsoluteFilePath),
  // OCR
  scannedPages: action(),
  ocrPages: action(isPages, optional(isDpi), optional(isString), optional(isOcrQuality), optional(isBoolean)),
  cancelOcr: action(),
  // batch
  batchProcess: action(
    listOf(isAbsoluteFilePath),
    isAbsoluteFilePath,
    (value) => isBatchAction(value) || listOf(isBatchAction)(value),
    optional(isString),
  ),
  // print (the main process writes the sheets into a folder of its own)
  printFiles: mainAction(
    isAbsoluteFilePath,
    isDpi,
    optional(isPages),
    optional(
      shape({
        forceImage: optional(isBoolean),
        autoRotate: optional(isBoolean),
        includeAnnots: optional(isBoolean),
        grayscale: optional(isBoolean),
      }),
    ),
  ),
  // crash recovery (worker writes directly to a main-owned temp file without bouncing bytes through renderer IPC)
  writeRecoveryDraft: mainAction(isAbsoluteFilePath, optional(isPositive)),
} as const satisfies Record<keyof WorkerActions, EngineAction<EngineCaller>> &
  Partial<Record<keyof PdfEngine, EngineAction<EngineCaller>>>;

/** A name on the list. */
export type EngineActionName = keyof typeof ENGINE_ACTIONS;

/** Public `PdfEngine` methods that may not be called from outside the worker, each with the reason. */
export const EXCLUDED_ENGINE_METHODS = {
  close: "`dispose` closes a tab's engine and forgets it",
  isEncrypted: "`info` answers it",
  setLanguage: "the worker calls it, with the language that comes with each message",
  language: "used inside the worker",
  pageRotation: "used by the tests",
  rasterize: "used inside `exportProtected`",
  renderPng: "used by the tests and by OCR",
  needsOcr: "`scannedPages` answers it",
  ocrPage: "takes the text recogniser; `ocrPages` calls it",
  hasUnmappedType3: "the worker's own text recovery",
  recoverType3: "takes the text recogniser; the worker's own text recovery",
  exportText: "`saveText` writes the file",
  exportCsv: "`saveCsv` writes the file",
  exportDocx: "takes a progress function; `saveDocx` calls it",
  printSvg: "`printFiles` calls it",
  printImage: "`printFiles` calls it",
  revisionState: "used inside the worker to key the render cache",
  writeRecoveryDraftToFile: "`writeRecoveryDraft` calls it",
  searchAsync: "cooperative async search used inside the worker",
  prepareOcrPage: "staged OCR used inside the worker pipeline",
  commitOcrPage: "staged OCR used inside the worker pipeline",
} as const satisfies Record<Exclude<keyof PdfEngine, EngineActionName>, string>;

// ---------- types for the callers ----------

type ActionSignature<N extends EngineActionName> = N extends keyof WorkerActions
  ? WorkerActions[N]
  : N extends keyof PdfEngine
    ? PdfEngine[N]
    : never;

/** The actions the user interface may call. */
export type RendererActionName = {
  [N in EngineActionName]: (typeof ENGINE_ACTIONS)[N]["caller"] extends "renderer" ? N : never;
}[EngineActionName];

export type EngineActionArgs<N extends EngineActionName> = Parameters<
  Extract<ActionSignature<N>, (...args: never[]) => unknown>
>;
export type EngineActionResult<N extends EngineActionName> = Awaited<
  ReturnType<Extract<ActionSignature<N>, (...args: never[]) => unknown>>
>;

// ---------- the check ----------

/** Why a call was refused; the main process turns it into a message in the user's language. */
export type EngineRefusal = "unknownAction" | "mainOnly" | "badArguments";

/** Is this name on the list? Own names only: `toString` and the like are not actions. */
export function isEngineAction(name: unknown): name is EngineActionName {
  return typeof name === "string" && Object.hasOwn(ENGINE_ACTIONS, name);
}

/** Null when `caller` may make this call with these arguments; otherwise why it is refused. */
export function checkEngineCall(method: unknown, args: unknown, caller: EngineCaller): EngineRefusal | null {
  if (!isEngineAction(method)) return "unknownAction";
  const entry: EngineAction<EngineCaller> = ENGINE_ACTIONS[method];
  if (entry.caller === "main" && caller !== "main") return "mainOnly";
  if (!Array.isArray(args) || args.length > entry.args.length) return "badArguments";
  return entry.args.every((check, i) => check(args[i])) ? null : "badArguments";
}
