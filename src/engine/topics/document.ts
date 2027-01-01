import * as mupdf from "mupdf";
import type { EngineContext } from "../context.ts";
import { documentHasSignatures } from "../sign-verify.ts";
import { repairType3FontBBoxes } from "../type3.ts";
import type { DocInfo, OutlineNode, SaveMode } from "../types.ts";

// ---------- document ----------

/**
 * Opens a PDF. If it asks for a password and none is given, it stays "pending": the
 * current document stays open until `unlock` succeeds (or `cancelOpen`).
 */
export function open(ctx: EngineContext, bytes: Uint8Array, title = "", password = ""): DocInfo {
  let doc: mupdf.PDFDocument | null = null;
  try {
    doc = mupdf.Document.openDocument(bytes, "application/pdf").asPDF();
  } catch {
    /* handled below */
  }
  if (!doc) throw new Error(ctx.t("engine.invalidPdf"));
  ctx.engine.cancelOpen();
  // needsPassword() can only be asked BEFORE authenticating: in MuPDF it
  // tries the empty password and so throws away the key already computed.
  const needsPw = doc.needsPassword();
  if (needsPw && !password) {
    // Touches no object before the password: MuPDF would cache the
    // content while still encrypted and the document would become unreadable.
    ctx.pending = { doc, title, bytes };
    return {
      pageCount: 0,
      pages: [],
      outline: [],
      title,
      canUndo: false,
      canRedo: false,
      dirty: false,
      encrypted: true,
      signed: false,
      saveMode: "normal",
    };
  }
  if (needsPw && !doc.authenticatePassword(password)) {
    doc.destroy();
    throw new Error(ctx.t("engine.wrongPassword"));
  }
  adopt(ctx, doc, title, needsPw ? password : "");
  ctx.baselineBytes = bytes.length <= 15_000_000 ? new Uint8Array(bytes) : null;
  if (ctx.signed) keepSignedBytes(ctx, ctx.baselineBytes ?? new Uint8Array(bytes));
  ctx.saveUndoStack = [];
  ctx.saveRedoStack = [];
  return ctx.engine.info();
}

/**
 * Remembers the bytes a signed document was read from, whatever their size: the next incremental
 * save must start with them, and signature checks read them instead of re-serialised bytes.
 * Called for signed documents only, so the memory use for other files is unchanged.
 */
export function keepSignedBytes(ctx: EngineContext, bytes: Uint8Array): void {
  ctx.appendBase = bytes;
  ctx.diskBytes = bytes;
}

/** Reopens internally, keeping the undo stack across saves. */
export function openKeepingSaveHistory(ctx: EngineContext, bytes: Uint8Array, title: string, password: string): void {
  const u = ctx.saveUndoStack;
  const r = ctx.saveRedoStack;
  const b = ctx.baselineBytes;
  const disk = ctx.diskBytes; // reopening in memory does not change what is on disk
  const pending = ctx.pending;
  ctx.pending = null;
  try {
    ctx.engine.open(bytes, title, password);
  } finally {
    ctx.pending = pending;
    ctx.saveUndoStack = u;
    ctx.saveRedoStack = r;
    ctx.baselineBytes = b;
    if (ctx.signed && disk) ctx.diskBytes = disk;
  }
}

/** Is there a document waiting for its open password? */
export function needsPassword(ctx: EngineContext): boolean {
  return ctx.pending !== null;
}

export function unlock(ctx: EngineContext, password: string): DocInfo {
  const p = ctx.pending;
  if (!p) throw new Error(ctx.t("engine.noPasswordPending"));
  if (!p.doc.authenticatePassword(password)) throw new Error(ctx.t("engine.wrongPassword"));
  ctx.pending = null;
  adopt(ctx, p.doc, p.title, password);
  if (ctx.signed) keepSignedBytes(ctx, new Uint8Array(p.bytes));
  return ctx.engine.info();
}

/** Gives up the document that was waiting for a password; the current document does not change. */
export function cancelOpen(ctx: EngineContext): void {
  ctx.pending?.doc.destroy();
  ctx.pending = null;
}

/** Releases unreferenced cached images, fonts and glyphs inside MuPDF's shared WASM store. */
export function releaseMuPdfStore(full = true): void {
  try {
    if (full) mupdf.emptyStore();
    else mupdf.shrinkStore(50);
  } catch {
    /* ignore if store API is unavailable */
  }
}

function adopt(ctx: EngineContext, doc: mupdf.PDFDocument, title: string, password: string): void {
  ctx.doc?.destroy();
  ctx.doc = doc;
  ctx.title = title;
  ctx.password = password;
  ctx.modified = false;
  ctx.encrypted = !doc.getTrailer().get("Encrypt").isNull();
  ctx.forgetRefs();
  ctx.bumpDocGen();
  ctx.signed = documentHasSignatures(doc);
  ctx.needsFullRewrite = false;
  ctx.incrementalFailed = false;
  ctx.appendBase = null;
  ctx.diskBytes = null;
  // Repairs inverted /FontBBox in Type 3 fonts BEFORE switching on the undo history.
  ctx.type3Info = repairType3FontBBoxes(doc);
  doc.enableJournal();
}

export function close(ctx: EngineContext): void {
  ctx.engine.cancelOpen();
  ctx.forgetRefs();
  ctx.doc?.destroy();
  ctx.doc = null;
  ctx.bumpDocGen();
  ctx.type3Info.clear();
  ctx.type3Cache.clear();
  ctx.baselineBytes = null;
  ctx.saveUndoStack = [];
  ctx.saveRedoStack = [];
  ctx.signed = false;
  ctx.needsFullRewrite = false;
  ctx.appendBase = null;
  ctx.diskBytes = null;
  releaseMuPdfStore(true);
}

/** Does the open document have at least one digital signature? */
export function hasSignatures(ctx: EngineContext): boolean {
  ctx.d();
  return ctx.signed;
}

/** How the next `save()` writes the file (see `SaveMode`). */
export function saveMode(ctx: EngineContext): SaveMode {
  ctx.d();
  if (!ctx.signed) return "normal";
  return ctx.needsFullRewrite || !canAppend(ctx) ? "rewrite" : "incremental";
}

/** Can the changes to this signed document be appended to the bytes it was read from? */
function canAppend(ctx: EngineContext): boolean {
  if (ctx.incrementalFailed || !ctx.appendBase) return false;
  if (ctx.incrementalAvailable === null) ctx.incrementalAvailable = ctx.incrementalProbe();
  // MuPDF cannot append to a file it had to repair while opening it.
  return ctx.incrementalAvailable && !ctx.d().wasRepaired();
}

export function info(ctx: EngineContext): DocInfo {
  const doc = ctx.d();
  const n = doc.countPages();
  const pages = [];
  for (let i = 0; i < n; i++) {
    const p = doc.loadPage(i);
    const [x0, y0, x1, y1] = p.getBounds();
    pages.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, label: p.getLabel() || String(i + 1) });
    p.destroy();
  }
  return {
    pageCount: n,
    pages,
    outline: outline(ctx),
    title: doc.getMetaData("info:Title") || ctx.title,
    canUndo: doc.canUndo() || ctx.saveUndoStack.length > 0,
    canRedo: doc.canRedo() || ctx.saveRedoStack.length > 0,
    dirty: ctx.modified,
    encrypted: ctx.encrypted,
    signed: ctx.signed,
    saveMode: ctx.engine.saveMode(),
  };
}

function outline(ctx: EngineContext): OutlineNode[] {
  type OutlineItems = ReturnType<mupdf.Document["loadOutline"]> | undefined;
  const walk = (items: OutlineItems): OutlineNode[] =>
    (items ?? []).map((it) => ({
      title: it.title ?? "",
      page: typeof it.page === "number" ? it.page : -1,
      children: walk(it.down),
    }));
  try {
    return walk(ctx.d().loadOutline());
  } catch {
    return [];
  }
}

/**
 * Opens bytes the app itself has just written (protected copy, compressed copy…).
 * With no password given, uses that of the current document.
 */
export function reopen(ctx: EngineContext, bytes: Uint8Array, title: string, password?: string): DocInfo {
  const info = ctx.engine.open(bytes, title, password ?? ctx.password);
  if (ctx.pending) {
    ctx.engine.cancelOpen();
    throw new Error(ctx.t("engine.wrongPassword"));
  }
  return info;
}

/** Is the open document encrypted (open password and/or restrictions)? */
export function isEncrypted(ctx: EngineContext): boolean {
  ctx.d();
  return ctx.encrypted;
}

/** Marks the document as changed again (e.g. writing to disk failed after `save`). */
export function markModified(ctx: EngineContext): DocInfo {
  ctx.modified = true;
  return ctx.engine.info();
}

/** Name of the document (used in the {file} placeholder); changes on "Save as". */
export function setTitle(ctx: EngineContext, title: string): void {
  ctx.title = title;
}
