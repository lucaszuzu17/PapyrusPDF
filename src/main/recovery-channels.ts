import { rm } from "node:fs/promises";
import { join } from "node:path";
import { app, ipcMain } from "electron";
import { MAX_RECOVERY_DRAFT_BYTES, type WriteRecoveryDraftResult } from "../engine/topics/save.ts";
import { callEngine } from "./engine-thread.ts";
import { valid } from "./file-call-check.ts";
import { checkBytes, checkPath } from "./ipc-args.ts";
import { mt, testHook } from "./main-state.ts";
import {
  adoptDraft,
  cleanExitDrafts,
  commitDraftFromTemp,
  createDraftTempPath,
  type DraftInput,
  deleteDraftAsync,
  deleteDraftsAsync,
  listDrafts,
  loadDraft,
  saveDraft,
} from "./recovery-store.ts";
import { isFromMainWindow } from "./window.ts";

// --- recovery of the session after a crash (offline auto-save) ---
const recoveryDir = () => join(app.getPath("userData"), "recovery");
/** Ids of the drafts this run saved: a clean exit removes only these, never an earlier session's drafts (R1). */
const draftsSavedThisRun = new Set<string>();
/** Monotonic delete/cancel counter per draft id so a tab closed/saved mid-write never resurrects a draft. */
const cancelSeq = new Map<string, number>();

const DRAFT_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const isDraftId = (value: unknown): value is string => typeof value === "string" && DRAFT_ID_RE.test(value);
const isDocId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

function assertMainSender(e: Electron.IpcMainInvokeEvent): void {
  if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
}

function checkOrigPath(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return valid(checkPath(value));
}

function checkDraftName(value: unknown): string {
  if (typeof value !== "string" || value.includes("\0")) throw new Error(mt("main.engineBadArguments"));
  return value;
}

export interface RecoveryWriteDraftResponse {
  status: "saved" | "too-large" | "failed";
  bytes?: number;
}

export function registerRecoveryChannels(): void {
  ipcMain.handle("recovery-list", (e) => {
    assertMainSender(e);
    if (__E2E_BUILD__ && testHook) return [];
    return listDrafts(recoveryDir());
  });

  ipcMain.handle("recovery-save", async (e, entry: unknown) => {
    assertMainSender(e);
    if (__E2E_BUILD__ && testHook) return false;
    if (!entry || typeof entry !== "object") throw new Error(mt("main.engineBadArguments"));
    const raw = entry as Partial<DraftInput>;
    if (!isDraftId(raw.id)) throw new Error(mt("main.engineBadArguments"));
    const bytes = valid(checkBytes(raw.bytes));
    const name = checkDraftName(raw.name ?? "");
    const origPath = checkOrigPath(raw.origPath);
    // Recorded before the write, so a half-written copy is still cleaned up on a clean exit.
    draftsSavedThisRun.add(raw.id);
    await saveDraft(recoveryDir(), { id: raw.id, name, origPath, bytes });
    return true;
  });

  ipcMain.handle("recovery-write-draft", async (e, req: unknown): Promise<RecoveryWriteDraftResponse> => {
    assertMainSender(e);
    if (__E2E_BUILD__ && testHook) return { status: "saved" };
    if (!req || typeof req !== "object") throw new Error(mt("main.engineBadArguments"));
    const raw = req as Record<string, unknown>;
    if (!isDocId(raw.docId) || !isDraftId(raw.id)) throw new Error(mt("main.engineBadArguments"));
    const name = checkDraftName(raw.name ?? "");
    const origPath = checkOrigPath(raw.origPath);
    const id = raw.id;
    const dir = recoveryDir();
    const startSeq = cancelSeq.get(id) ?? 0;
    draftsSavedThisRun.add(id);
    const tmpPath = createDraftTempPath(dir, id);
    try {
      const result = (await callEngine(
        "writeRecoveryDraft",
        [tmpPath, MAX_RECOVERY_DRAFT_BYTES],
        raw.docId,
        "main",
      )) as WriteRecoveryDraftResult;
      if (result.status === "too-large") {
        await rm(tmpPath, { force: true }).catch(() => {});
        return { status: "too-large", bytes: result.bytes };
      }
      if ((cancelSeq.get(id) ?? 0) !== startSeq) {
        // Tab was closed or saved while the draft was being written: discard the temp file without resurrecting it.
        await rm(tmpPath, { force: true }).catch(() => {});
        return { status: "saved", bytes: result.bytes };
      }
      await commitDraftFromTemp(dir, tmpPath, { id, name, origPath });
      return { status: "saved", bytes: result.bytes };
    } catch (err) {
      await rm(tmpPath, { force: true }).catch(() => {});
      console.warn(`[recovery] write-draft ${id}: ${err instanceof Error ? err.message : String(err)}`);
      return { status: "failed" };
    }
  });

  ipcMain.handle("recovery-adopt", async (e, req: unknown): Promise<boolean> => {
    assertMainSender(e);
    if (__E2E_BUILD__ && testHook) return false;
    if (!req || typeof req !== "object") throw new Error(mt("main.engineBadArguments"));
    const raw = req as Record<string, unknown>;
    if (!isDraftId(raw.oldId) || !isDraftId(raw.newId)) throw new Error(mt("main.engineBadArguments"));
    const name = checkDraftName(raw.name ?? "");
    const origPath = checkOrigPath(raw.origPath);
    draftsSavedThisRun.add(raw.newId);
    return adoptDraft(recoveryDir(), raw.oldId, raw.newId, { name, origPath });
  });

  ipcMain.handle("recovery-load", (e, id: unknown) => {
    assertMainSender(e);
    if (!isDraftId(id)) throw new Error(mt("main.engineBadArguments"));
    return loadDraft(recoveryDir(), id);
  });

  ipcMain.handle("recovery-delete", async (e, id: unknown) => {
    assertMainSender(e);
    if (!isDraftId(id)) throw new Error(mt("main.engineBadArguments"));
    cancelSeq.set(id, (cancelSeq.get(id) ?? 0) + 1);
    await deleteDraftAsync(recoveryDir(), id);
    return true;
  });

  // Restore / Dismiss: removes only the drafts that were offered, so this session's own drafts are kept.
  ipcMain.handle("recovery-clear", async (e, ids: unknown) => {
    assertMainSender(e);
    const offered = Array.isArray(ids) ? ids.filter(isDraftId) : [];
    for (const id of offered) cancelSeq.set(id, (cancelSeq.get(id) ?? 0) + 1);
    await deleteDraftsAsync(recoveryDir(), offered);
    return true;
  });
}

export function cleanExit(): void {
  if (!(__E2E_BUILD__ && testHook)) cleanExitDrafts(recoveryDir(), draftsSavedThisRun);
}
