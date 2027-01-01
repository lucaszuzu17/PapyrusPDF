// Typed access to the engine (which runs in a thread of the main process).

import type { HeaderFooterSpec, ImagePageOptions, ProtectOptions, WatermarkSpec } from "../../engine/core.ts";
import type {
  BatchAction,
  BatesSpec,
  CreateFieldSpec,
  CropMargins,
  DigitalSignOptions,
  EditTextRequest,
  NewAnnot,
  OptimizeOptions,
  OutlineNode,
  PageLabelRule,
  Rect,
  SmartRedactRequest,
} from "../../engine/types.ts";
import type { EngineCallMeta } from "../../preload/index.ts";
import type { EngineActionArgs, EngineActionResult, RendererActionName } from "../../shared/engine-actions.ts";
import { guardEngineCall, RewriteCancelledError, type RewriteConfirm } from "./rewrite-guard.ts";

export type {
  HeaderFooterSpec,
  ImagePageOptions,
  MarginPos,
  ProtectOptions,
  WatermarkSpec,
} from "../../engine/core.ts";
export type * from "../../engine/types.ts";

// Each tab has its own document in the engine. The calls go to the tab that is active at the moment they
// are made: an answer that arrives after switching tabs still belongs to the right document.
let activeDoc = 0;
export const setEngineDoc = (id: number) => {
  activeDoc = id;
};
export const engineDoc = () => activeDoc;
/** Frees the document of a closed tab. */
export const disposeDoc = (id: number) => window.papyrus.engine(id, "dispose");
/** Cancels any queued or in-flight engine call tagged with `cancelKey`. */
export const cancelEngineKey = (cancelKey: string): Promise<void> =>
  window.papyrus.cancelEngineKey ? window.papyrus.cancelEngineKey(cancelKey) : Promise.resolve();

// The app's own "signatures will no longer be valid" dialog, registered by state.tsx. Until it is
// registered, a rewriting action on a signed document is cancelled rather than run unasked.
let rewriteConfirm: RewriteConfirm | null = null;
export const setRewriteConfirm = (confirm: RewriteConfirm | null) => {
  rewriteConfirm = confirm;
};

/**
 * Engine methods for the document `doc()` names at the time of each call.
 * Names, arguments and results are typed from the allowed-action list (src/shared/engine-actions.ts).
 */
function engineFor(doc: () => number) {
  const invoke = async <N extends RendererActionName>(
    method: N,
    args: EngineActionArgs<N>,
    meta?: EngineCallMeta,
  ): Promise<EngineActionResult<N>> => {
    const id = doc(); // the tab at the moment of the call, even if the person switches tabs while asked
    const signed = () => window.papyrus.engine(id, "hasSignatures");
    if (!(await guardEngineCall(method, signed, rewriteConfirm))) throw new RewriteCancelledError(method);
    if (meta && typeof window.papyrus.engineWithMeta === "function") {
      return window.papyrus.engineWithMeta(id, method, args, meta);
    }
    return window.papyrus.engine(id, method, ...args);
  };
  const call = <N extends RendererActionName>(
    method: N,
    ...args: EngineActionArgs<N>
  ): Promise<EngineActionResult<N>> => invoke(method, args);
  return {
    open: (bytes: Uint8Array, name: string) => call("open", bytes, name),
    needsPassword: () => call("needsPassword"),
    unlock: (pw: string) => call("unlock", pw),
    cancelOpen: () => call("cancelOpen"),
    /** Opens bytes the app has just written; with no password given, uses that of the current document. */
    reopen: (bytes: Uint8Array, title: string, password?: string) => call("reopen", bytes, title, password),
    markModified: () => call("markModified"),
    info: () => call("info"),
    save: () => call("save"),
    hasSignatures: () => call("hasSignatures"),
    saveMode: () => call("saveMode"),
    undo: () => call("undo"),
    redo: () => call("redo"),
    render: (page: number, scale: number, meta?: EngineCallMeta) => {
      const id = doc();
      const isThumb = scale <= 0.4;
      const effectiveMeta: EngineCallMeta = meta ?? {
        priority: isThumb ? "normal" : "urgent",
        cancelKey: `${isThumb ? "thumb" : "page"}:${id}:${page}`,
      };
      return invoke("render", [page, scale], effectiveMeta);
    },
    pageText: (page: number) => call("pageText", page),
    search: (q: string) => call("search", q),
    annotations: (page: number) => call("annotations", page),
    allAnnotations: () => call("allAnnotations"),
    addAnnotation: (page: number, spec: NewAnnot, author = "") => call("addAnnotation", page, spec, author),
    deleteAnnotation: (page: number, id: number) => call("deleteAnnotation", page, id),
    setAnnotationContents: (page: number, id: number, text: string) => call("setAnnotationContents", page, id, text),
    applyAllRedactions: () => call("applyAllRedactions"),
    fields: (page: number) => call("fields", page),
    setField: (page: number, id: number, value: string | boolean) => call("setField", page, id, value),
    rotatePages: (pages: number[], deg: number) => call("rotatePages", pages, deg),
    deletePages: (pages: number[]) => call("deletePages", pages),
    reorderPages: (order: number[]) => call("reorderPages", order),
    insertBlankPage: (at: number) => call("insertBlankPage", at),
    insertFromPdf: (bytes: Uint8Array, at: number) => call("insertFromPdf", bytes, at),
    extractPages: (pages: number[]) => call("extractPages", pages),
    split: (every: number) => call("split", every),
    editText: (req: EditTextRequest) => call("editText", req),
    scannedPages: () => call("scannedPages"),
    ocrPages: (
      pages: number[],
      langs = "por",
      dpi = 300,
      quality: "neural" | "best" | "fast" = "neural",
      cleanup = true,
    ) => call("ocrPages", pages, dpi, langs, quality, cleanup),
    cancelOcr: () => call("cancelOcr"),
    peekBytes: () => call("peekBytes"),
    draftBytes: () => call("draftBytes"),
    createField: (spec: CreateFieldSpec) => call("createField", spec),
    deleteField: (page: number, id: number) => call("deleteField", page, id),
    autoDetectFields: (page: number) => call("autoDetectFields", page),
    inspectPfx: (pfxBytes: Uint8Array, password: string) => call("inspectPfx", pfxBytes, password),
    signDigital: (opts: DigitalSignOptions) => call("signDigital", opts),
    verifySignatures: (rawBytes?: Uint8Array) => call("verifySignatures", rawBytes),
    setTitle: (title: string) => call("setTitle", title),
    exportProtected: (opts: ProtectOptions) => call("exportProtected", opts),
    exportUnprotected: () => call("exportUnprotected"),
    exportCompressed: (level: "light" | "medium" | "strong") => call("exportCompressed", level),
    addHeaderFooter: (spec: HeaderFooterSpec) => call("addHeaderFooter", spec),
    addWatermark: (spec: WatermarkSpec) => call("addWatermark", spec),
    imagesToPdf: (images: Uint8Array[], opts: ImagePageOptions, title: string) =>
      call("imagesToPdf", images, opts, title),
    insertImages: (images: Uint8Array[], at: number, opts: ImagePageOptions) => call("insertImages", images, at, opts),
    pageImage: (page: number, dpi: number, format: "png" | "jpg") => call("pageImage", page, dpi, format),
    exportImages: (dir: string, base: string, pages: number[], dpi: number, format: "png" | "jpg") =>
      call("exportImages", dir, base, pages, dpi, format),
    saveDocx: (path: string) => call("saveDocx", path),
    saveText: (path: string) => call("saveText", path),
    saveCsv: (path: string) => call("saveCsv", path),
    removeWatermarks: () => call("removeWatermarks"),
    replaceText: (needle: string, replacement: string, opts?: { page?: number; matchCase?: boolean }) =>
      call("replaceText", needle, replacement, opts ?? {}),
    addImageToPage: (page: number, rect: Rect, bytes: Uint8Array) => call("addImageToPage", page, rect, bytes),
    cropPages: (pages: number[], margins: CropMargins) => call("cropPages", pages, margins),
    normalizePageSizes: (pages: number[], target: "A4" | "Letter") => call("normalizePageSizes", pages, target),
    flatten: () => call("flatten"),
    sanitizeMetadata: () => call("sanitizeMetadata"),
    setOutline: (nodes: OutlineNode[]) => call("setOutline", nodes),
    comparePdf: (otherBytes: Uint8Array, otherName: string) => call("comparePdf", otherBytes, otherName),
    /** `processedSuffix` names results whose plain name is taken: `name (processed).pdf`. */
    batchProcess: (paths: string[], outDir: string, action: BatchAction | BatchAction[], processedSuffix?: string) =>
      call("batchProcess", paths, outDir, action, processedSuffix),
    auditSpace: () => call("auditSpace"),
    exportOptimized: (opts: OptimizeOptions) => call("exportOptimized", opts),
    redactByPatterns: (req: SmartRedactRequest) => call("redactByPatterns", req),
    addBatesNumbering: (spec: BatesSpec) => call("addBatesNumbering", spec),
    setPageLabelRules: (rules: PageLabelRule[]) => call("setPageLabelRules", rules),
    clearPageLabels: () => call("clearPageLabels"),
    commentsSummary: () => call("commentsSummary"),
    exportCommentsSummary: (format: "md" | "csv" | "pdf") => call("exportCommentsSummary", format),
    saveCommentsSummary: (path: string, format: "md" | "csv" | "pdf") => call("saveCommentsSummary", path, format),
    attachments: () => call("attachments"),
    getAttachmentData: (key: string) => call("getAttachmentData", key),
    addAttachment: (filename: string, bytes: Uint8Array, mimetype?: string) =>
      call("addAttachment", filename, bytes, mimetype),
    deleteAttachment: (key: string) => call("deleteAttachment", key),
    layers: () => call("layers"),
    setLayerVisibility: (index: number, visible: boolean) => call("setLayerVisibility", index, visible),
    links: (page: number) => call("links", page),
    addLink: (page: number, rect: Rect, target: { page: number } | { uri: string }) =>
      call("addLink", page, rect, target),
    deleteLink: (page: number, linkIndex: number) => call("deleteLink", page, linkIndex),
    autoOutline: () => call("autoOutline"),
  };
}

/** Engine of the active tab. */
export const engine = engineFor(() => activeDoc);
/** Engine of a given tab (e.g. a document being opened in a new tab). */
export const engineAt = (id: number) => engineFor(() => id);
