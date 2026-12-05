import { join } from "node:path";
import { app, ipcMain } from "electron";
import { testHook } from "./main-state.ts";
import {
  cleanExitDrafts,
  deleteDraft,
  deleteDrafts,
  type DraftInput,
  listDrafts,
  loadDraft,
  saveDraft,
} from "./recovery-store.ts";

// --- recovery of the session after a crash (offline auto-save) ---
const recoveryDir = () => join(app.getPath("userData"), "recovery");
/** Ids of the drafts this run saved: a clean exit removes only these, never an earlier session's drafts (R1). */
const draftsSavedThisRun = new Set<string>();

export function registerRecoveryChannels(): void {
  ipcMain.handle("recovery-list", () => {
    if (__E2E_BUILD__ && testHook) return [];
    return listDrafts(recoveryDir());
  });
  ipcMain.handle("recovery-save", async (_e, entry: DraftInput) => {
    if (__E2E_BUILD__ && testHook) return false;
    // Recorded before the write, so a half-written copy is still cleaned up on a clean exit.
    if (entry && typeof entry.id === "string") draftsSavedThisRun.add(entry.id);
    await saveDraft(recoveryDir(), entry);
    return true;
  });
  ipcMain.handle("recovery-load", (_e, id: string) => loadDraft(recoveryDir(), id));
  ipcMain.handle("recovery-delete", (_e, id: string) => {
    deleteDraft(recoveryDir(), id);
    return true;
  });
  // Restore / Dismiss: removes only the drafts that were offered, so this session's own drafts are kept.
  ipcMain.handle("recovery-clear", (_e, ids: unknown) => {
    const offered = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
    deleteDrafts(recoveryDir(), offered);
    return true;
  });
}

export function cleanExit(): void {
  if (!(__E2E_BUILD__ && testHook)) cleanExitDrafts(recoveryDir(), draftsSavedThisRun);
}
