import { useCallback, useEffect } from "react";
import { draftIdFor } from "../../../shared/recovery-ids.ts";
import { engineAt } from "../api.ts";
import { autosaveTabs, tabsToAutosave } from "../autosave.ts";
import { restoreDrafts } from "../restore-drafts.ts";
import { SESSION_KEY } from "./helpers.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { FileActions } from "./use-file-actions.ts";
import type { Language } from "./use-language.ts";
import type { Tasks } from "./use-tasks.ts";

/** Crash recovery: the drafts offered at start-up, and the auto-save that writes them. */
export function useRecovery(state: DocumentState, language: Language, tasks: Tasks, fileActions: FileActions) {
  const { doc, tabs, docRef, tabsRef, busyRef, recoveryItems, setRecoveryItems } = state;
  const { tRef } = language;
  const { notify, task } = tasks;
  const { openInNewTab } = fileActions;

  // initial check for recovery drafts (after an unexpected crash)
  useEffect(() => {
    window.papyrus
      .recoveryList()
      .then((list) => {
        if (list.length) setRecoveryItems(list);
      })
      .catch(() => {});
  }, [setRecoveryItems]);

  // Periodic offline auto-save (every 45 s): one recovery draft for every tab with unsaved changes,
  // background tabs included (R8). Each tab is read through its own engine session, one at a time.
  const anyTabDirty = !!doc?.info.dirty || tabs.some((x) => x.dirty && x.id !== doc?.id);
  useEffect(() => {
    if (!anyTabDirty) return;
    /** The open tabs, with the front tab's name, path and unsaved state taken from its live document. */
    const currentTabs = () => {
      const front = docRef.current;
      return tabsRef.current.map((x) =>
        front && x.id === front.id ? { ...x, name: front.name, path: front.path, dirty: front.info.dirty } : x,
      );
    };
    const tm = window.setInterval(async () => {
      if (busyRef.current > 0) return;
      const pending = tabsToAutosave(currentTabs(), docRef.current?.id ?? null);
      const report = await autosaveTabs(pending, async (x) => {
        const bytes = await engineAt(x.id).draftBytes();
        if (bytes.length > 25_000_000) return;
        const id = draftIdFor(SESSION_KEY, x.id);
        await window.papyrus.recoverySave({ id, name: x.name, origPath: x.path, bytes });
        // closed or saved while this draft was being written: the draft is no longer wanted
        if (!currentTabs().some((t) => t.id === x.id && t.dirty)) await window.papyrus.recoveryDelete(id);
      });
      for (const f of report.failed) console.warn(`[auto-save] tab ${f.id}: ${f.error}`);
    }, 45_000);
    return () => window.clearInterval(tm);
  }, [anyTabDirty, busyRef, docRef, tabsRef]);

  const restoreRecovery = useCallback(async () => {
    const list = recoveryItems;
    setRecoveryItems([]);
    const { restored, kept } = await restoreDrafts(list, {
      load: (id) => window.papyrus.recoveryLoad(id),
      open: (d) =>
        task(tRef.current("state.opening"), () =>
          openInNewTab({ path: null, name: d.name, bytes: d.bytes }, { unsaved: true }),
        ),
      saveAgain: (tab, d) =>
        window.papyrus.recoverySave({
          id: draftIdFor(SESSION_KEY, tab),
          name: d.name,
          origPath: d.origPath,
          bytes: d.bytes,
        }),
      // Only the restored drafts are removed; this session's own drafts stay.
      remove: (id) => window.papyrus.recoveryClear([id]),
    });
    if (kept.length) setRecoveryItems(kept);
    if (restored) notify(tRef.current("state.recoveryRestored", { n: restored }));
  }, [recoveryItems, openInNewTab, task, notify, setRecoveryItems, tRef]);

  const dismissRecovery = useCallback(async () => {
    const ids = recoveryItems.map((x) => x.id);
    setRecoveryItems([]);
    // Only the offered drafts are removed; this session's own drafts stay.
    await window.papyrus.recoveryClear(ids).catch(() => {});
  }, [recoveryItems, setRecoveryItems]);

  return { restoreRecovery, dismissRecovery };
}
