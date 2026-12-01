import * as mupdf from "mupdf";
import { copyChanges, holdsAllOf } from "../append-changes.ts";
import type { EngineContext } from "../context.ts";
import { INCREMENTAL_OPTIONS, SAVE_OPTIONS, startsWithBytes } from "../save-options.ts";
import type { DocInfo } from "../types.ts";
import { keepSignedBytes, openKeepingSaveHistory } from "./document.ts";

/**
 * Saves and keeps an earlier snapshot in the undo stack, so that `Ctrl+Z` works even after saving.
 */
export function save(ctx: EngineContext): Uint8Array {
  // Bytes first, so a failed incremental save leaves the document and its history as they were.
  // A signed document appends its changes (its signatures stay valid); every other save is as before.
  const out = ctx.engine.saveMode() === "incremental" ? appendedBytes(ctx) : ctx.engine.peekBytes();
  if (ctx.modified && ctx.baselineBytes && ctx.baselineBytes.length <= 15_000_000) {
    pushSaveSnapshot(ctx.saveUndoStack, ctx.baselineBytes);
    ctx.saveRedoStack = [];
  }
  reopenFrom(ctx, out);
  ctx.baselineBytes = out.length <= 15_000_000 ? out : null;
  ctx.modified = false;
  ctx.needsFullRewrite = false;
  if (ctx.signed) keepSignedBytes(ctx, out);
  return out;
}

/**
 * The current document saved incrementally: the bytes it was read from, unchanged, followed by the
 * changes. If MuPDF cannot append to this file, nothing changes, the next save rewrites it (so the
 * caller can warn first), and an error says so (`engine.incrementalSaveFailed`).
 */
export function appendedBytes(ctx: EngineContext): Uint8Array {
  let out: Uint8Array | null = null;
  try {
    out = ctx.engine.peekBytes(INCREMENTAL_OPTIONS);
  } catch {
    out = null;
  }
  if (!out || !ctx.appendBase || !startsWithBytes(out, ctx.appendBase)) {
    ctx.incrementalFailed = true;
    throw new Error(ctx.t("engine.incrementalSaveFailed"));
  }
  return out;
}

function writtenBytes(doc: mupdf.PDFDocument, options: string): Uint8Array {
  const buf = doc.saveToBuffer(options);
  const out = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  return out;
}

/**
 * The bytes a signed document was opened from followed by its changes, written from a copy that is then read back
 * and compared with the document. Throws when the copy is not faithful. See append-changes.ts for why a copy.
 */
function bytesWithChanges(ctx: EngineContext): Uint8Array {
  if (!ctx.appendBase) throw new Error(ctx.t("engine.incrementalSaveFailed"));
  const copy = scratch(ctx, ctx.appendBase);
  let check: mupdf.PDFDocument | null = null;
  try {
    if (!copyChanges(ctx.d(), copy)) return new Uint8Array(ctx.appendBase);
    const out = writtenBytes(copy, INCREMENTAL_OPTIONS);
    check = scratch(ctx, out);
    if (!holdsAllOf(ctx.d(), check)) throw new Error(ctx.t("engine.incrementalSaveFailed"));
    return out;
  } finally {
    check?.destroy();
    copy.destroy();
  }
}

/**
 * Serialises an instant copy of the current bytes WITHOUT changing the state or history (auto-recovery and checks).
 * A signed document that can still append is never written itself: writing it, even for an export, makes MuPDF
 * leave its changes out of the next incremental save. If the copy fails, the next save rewrites the file.
 */
export function peekBytes(ctx: EngineContext, options = SAVE_OPTIONS): Uint8Array {
  if (ctx.engine.saveMode() !== "incremental") return writtenBytes(ctx.d(), options);
  if (options === INCREMENTAL_OPTIONS) return bytesWithChanges(ctx);
  let copy: mupdf.PDFDocument | null = null;
  try {
    copy = scratch(ctx, bytesWithChanges(ctx));
    return writtenBytes(copy, options);
  } catch {
    ctx.incrementalFailed = true;
    return writtenBytes(ctx.d(), options);
  } finally {
    copy?.destroy();
  }
}

/** The bytes of a crash-recovery draft: a signed document that can still append keeps its signatures valid in it. */
export function draftBytes(ctx: EngineContext): Uint8Array {
  if (ctx.engine.saveMode() === "incremental") {
    try {
      return appendedBytes(ctx);
    } catch {
      /* it cannot be appended to: the draft is rewritten, and so will be the next save, after the warning */
    }
  }
  return ctx.engine.peekBytes();
}

function pushSaveSnapshot(stack: Uint8Array[], bytes: Uint8Array): void {
  stack.push(bytes);
  const maxBytes = 40_000_000;
  let total = stack.reduce((s, b) => s + b.length, 0);
  while (stack.length > 6 || (stack.length > 1 && total > maxBytes)) {
    total -= stack.shift()!.length;
  }
}

/** Bytes of the current document. Reopens from them, preserving password, state and snapshots across saves. */
export function serialize(ctx: EngineContext, options = SAVE_OPTIONS): Uint8Array {
  const out = ctx.engine.peekBytes(options);
  reopenFrom(ctx, out);
  return out;
}

/** Reopens the document from `out`, keeping its password, its unsaved state and the snapshots across saves. */
function reopenFrom(ctx: EngineContext, out: Uint8Array): void {
  const { title, password, modified } = ctx;
  openKeepingSaveHistory(ctx, out, title, password);
  ctx.modified = modified;
}

/** Opens bytes as a separate document (for exports that do not touch the current document). */
export function scratch(ctx: EngineContext, bytes: Uint8Array): mupdf.PDFDocument {
  const d = mupdf.Document.openDocument(bytes, "application/pdf").asPDF()!;
  if (d.needsPassword() && ctx.password) d.authenticatePassword(ctx.password);
  return d;
}

/**
 * The current document, put aside by undo or redo across a save. A signed document that can append is kept in its
 * appended form, so that its signatures are still valid when it comes back. One that has to be rewritten is
 * remembered as such, so that the app still warns before the next save.
 */
function setAside(ctx: EngineContext, stack: Uint8Array[]): void {
  const bytes = draftBytes(ctx);
  if (ctx.engine.saveMode() === "rewrite") ctx.rewrittenSnapshots.add(bytes);
  if (bytes.length <= 15_000_000) pushSaveSnapshot(stack, bytes);
}

/** Goes back, or forward, to a snapshot taken across a save. */
function reopenSnapshot(ctx: EngineContext, bytes: Uint8Array): void {
  openKeepingSaveHistory(ctx, bytes, ctx.title, ctx.password);
  ctx.needsFullRewrite = ctx.signed && ctx.rewrittenSnapshots.has(bytes);
  ctx.baselineBytes = bytes;
  ctx.modified = true;
}

export function undo(ctx: EngineContext): DocInfo {
  if (ctx.d().canUndo()) {
    ctx.d().undo();
    ctx.modified = true;
    ctx.forgetRefs();
    return ctx.engine.info();
  }
  if (ctx.saveUndoStack.length > 0) {
    setAside(ctx, ctx.saveRedoStack);
    reopenSnapshot(ctx, ctx.saveUndoStack.pop()!);
  }
  return ctx.engine.info();
}

export function redo(ctx: EngineContext): DocInfo {
  if (ctx.d().canRedo()) {
    ctx.d().redo();
    ctx.modified = true;
    ctx.forgetRefs();
    return ctx.engine.info();
  }
  if (ctx.saveRedoStack.length > 0) {
    setAside(ctx, ctx.saveUndoStack);
    reopenSnapshot(ctx, ctx.saveRedoStack.pop()!);
  }
  return ctx.engine.info();
}
