import { closeSync, fsyncSync, openSync, rmSync, writeSync } from "node:fs";
import * as mupdf from "mupdf";
import { copyChanges, holdsAllOf } from "../append-changes.ts";
import type { EngineContext } from "../context.ts";
import { INCREMENTAL_OPTIONS, SAVE_OPTIONS, startsWithBytes } from "../save-options.ts";
import type { DocInfo } from "../types.ts";
import { keepSignedBytes, openKeepingSaveHistory } from "./document.ts";

/** Maximum size of an auto-saved crash-recovery draft (25 MB). */
export const MAX_RECOVERY_DRAFT_BYTES = 25_000_000;

/** Outcome of writing a recovery draft directly from the engine to a temporary file. */
export type WriteRecoveryDraftResult = { status: "saved"; bytes: number } | { status: "too-large"; bytes: number };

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
  try {
    return new Uint8Array(buf.asUint8Array());
  } finally {
    buf.destroy();
  }
}

/**
 * The bytes a signed document was opened from followed by its changes, written from a copy that is then read back
 * and compared with the document. Throws when the copy is not faithful. See append-changes.ts for why a copy.
 */
function bytesWithChanges(ctx: EngineContext): Uint8Array {
  if (!ctx.appendBase) throw new Error(ctx.t("engine.incrementalSaveFailed"));
  const copy = scratch(ctx, ctx.appendBase);
  let check: mupdf.PDFDocument | null = null;
  let buf: mupdf.Buffer | null = null;
  try {
    if (!copyChanges(ctx.d(), copy)) return new Uint8Array(ctx.appendBase);
    buf = copy.saveToBuffer(INCREMENTAL_OPTIONS);
    check = scratch(ctx, buf);
    if (!holdsAllOf(ctx.d(), check)) throw new Error(ctx.t("engine.incrementalSaveFailed"));
    return new Uint8Array(buf.asUint8Array());
  } finally {
    check?.destroy();
    buf?.destroy();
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

function writeSyncedToTemp(filePath: string, data: Uint8Array): void {
  const fd = openSync(filePath, "w");
  let ok = false;
  try {
    let offset = 0;
    while (offset < data.byteLength) {
      offset += writeSync(fd, data, offset, data.byteLength - offset);
    }
    fsyncSync(fd);
    ok = true;
  } finally {
    closeSync(fd);
    if (!ok) rmSync(filePath, { force: true });
  }
}

/** Checks a MuPDF buffer against `maxBytes` BEFORE copying or writing, then writes its zero-copy view + fsync. */
function writeBufferToTemp(buf: mupdf.Buffer, tmpPath: string, maxBytes: number): WriteRecoveryDraftResult {
  try {
    const bytes = buf.getLength();
    if (bytes > maxBytes) return { status: "too-large", bytes };
    // No WASM calls occur while `view` is written, so libmupdf.HEAPU8 cannot detach.
    writeSyncedToTemp(tmpPath, buf.asUint8Array());
    return { status: "saved", bytes };
  } finally {
    buf.destroy();
  }
}

/**
 * Writes a crash-recovery draft directly from MuPDF to `tmpPath` without copying bytes into JS or crossing IPC.
 * - For a signed document in incremental mode, `appendBase.length > maxBytes` is a provable lower bound on the
 *   incremental output (`out` always starts with `appendBase`), so it exits in O(1) with 0 bytes allocated.
 * - For unsigned or rewrite-mode documents, original size is NEVER trusted (deleting pages can shrink a >25 MB PDF
 *   below the limit): MuPDF serialises to a WASM buffer, checks `buf.getLength() > maxBytes` first, and writes the
 *   zero-copy WASM view directly to `tmpPath` with `fsync` before destroying the buffer.
 */
export function writeRecoveryDraftToFile(
  ctx: EngineContext,
  tmpPath: string,
  maxBytes = MAX_RECOVERY_DRAFT_BYTES,
): WriteRecoveryDraftResult {
  const mode = ctx.engine.saveMode();
  if (mode === "incremental" && ctx.appendBase) {
    if (ctx.appendBase.length > maxBytes) {
      return { status: "too-large", bytes: ctx.appendBase.length };
    }
    const copy = scratch(ctx, ctx.appendBase);
    let check: mupdf.PDFDocument | null = null;
    let buf: mupdf.Buffer | null = null;
    let unchanged = false;
    let incrementalOk = false;
    let tooLargeBytes = 0;
    try {
      if (!copyChanges(ctx.d(), copy)) {
        unchanged = true;
        incrementalOk = true;
      } else {
        buf = copy.saveToBuffer(INCREMENTAL_OPTIONS);
        const bytes = buf.getLength();
        if (bytes > maxBytes) {
          tooLargeBytes = bytes;
        } else if (!startsWithBytes(buf.asUint8Array(), ctx.appendBase)) {
          ctx.incrementalFailed = true;
        } else {
          check = scratch(ctx, buf);
          if (holdsAllOf(ctx.d(), check)) {
            incrementalOk = true;
          } else {
            ctx.incrementalFailed = true;
          }
        }
      }
    } catch {
      ctx.incrementalFailed = true;
    } finally {
      check?.destroy();
      copy.destroy();
      if (!incrementalOk) {
        buf?.destroy();
        buf = null;
      }
    }
    if (tooLargeBytes > 0) return { status: "too-large", bytes: tooLargeBytes };
    if (incrementalOk) {
      // Disk write runs outside the incremental catch so OS errors (ENOSPC/EPERM) never flip incrementalFailed.
      if (unchanged) {
        writeSyncedToTemp(tmpPath, ctx.appendBase);
        return { status: "saved", bytes: ctx.appendBase.length };
      }
      return writeBufferToTemp(buf!, tmpPath, maxBytes);
    }
  }
  return writeBufferToTemp(ctx.d().saveToBuffer(SAVE_OPTIONS), tmpPath, maxBytes);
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

/** Opens bytes or a MuPDF buffer as a separate document (for exports that do not touch the current document). */
export function scratch(ctx: EngineContext, bytes: Uint8Array | mupdf.Buffer): mupdf.PDFDocument {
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
