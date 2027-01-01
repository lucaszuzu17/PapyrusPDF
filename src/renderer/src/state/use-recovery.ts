import { useCallback, useEffect, useRef } from "react";
import { draftIdFor } from "../../../shared/recovery-ids.ts";
import { createAutosaveController } from "../autosave.ts";
import { restoreDrafts } from "../restore-drafts.ts";
import { SESSION_KEY } from "./helpers.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { FileActions } from "./use-file-actions.ts";
import type { Language } from "./use-language.ts";
import type { Tasks } from "./use-tasks.ts";

/** Crash recovery: the drafts offered at start-up, and the auto-save that writes them. */
export function useRecovery(state: DocumentState, language: Language, tasks: Tasks, fileActions: FileActions) {
  const { doc, tabs, docRef, tabsRef, snaps, busyRef, recoveryItems, setRecoveryItems } = state;
  const { tRef } = language;
  const { notify, task } = tasks;
  const { openInNewTab } = fileActions;
  const controllerRef = useRef<ReturnType<typeof createAutosaveController> | null>(null);
  if (!controllerRef.current) controllerRef.current = createAutosaveController();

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
  // background tabs included (R8). Drafts are written directly in the worker with zero PDF bytes over IPC.
  const anyTabDirty = !!doc?.info.dirty || tabs.some((x) => x.dirty && x.id !== doc?.id);
  useEffect(() => {
    if (!anyTabDirty) return;
    /** Open tabs with live name, path, dirty flag, and `(gen, rev)` for both front and stashed tabs. */
    const currentTabs = () => {
      const front = docRef.current;
      return tabsRef.current.map((x) => {
        const live = front && x.id === front.id ? front : snaps.current.get(x.id)?.doc;
        return live
          ? { ...x, name: live.name, path: live.path, dirty: live.info.dirty, gen: live.gen, rev: live.rev }
          : x;
      });
    };
    const tm = window.setInterval(async () => {
      if (busyRef.current > 0) return;
      const controller = controllerRef.current!;
      const snapshot = currentTabs();
      const nameById = new Map(snapshot.map((x) => [x.id, x.name]));
      const report = await controller.runCycle(snapshot, docRef.current?.id ?? null, async (x) => {
        const id = draftIdFor(SESSION_KEY, x.id);
        const res = await window.papyrus.recoveryWriteDraft({
          docId: x.id,
          id,
          name: x.name,
          origPath: x.path,
        });
        if (res.status === "too-large") return { status: "too-large", bytes: res.bytes };
        if (res.status === "failed") throw new Error("recovery write failed");
        // Closed or saved while this draft was being written: remove it so no stale draft remains.
        if (!currentTabs().some((t) => t.id === x.id && t.dirty)) {
          await window.papyrus.recoveryDelete(id).catch(() => {});
          controller.clearTab(x.id);
          return { status: "skipped" };
        }
        return { status: "saved" };
      });
      for (const s of report.skippedTooLarge) {
        if (controller.shouldNotify(s.id, "too-large")) {
          notify(tRef.current("recovery.skippedTooLarge", { name: nameById.get(s.id) ?? "" }));
        }
      }
      for (const f of report.failed) {
        console.warn(`[auto-save] tab ${f.id}: ${f.error}`);
        if (controller.shouldNotify(f.id, "failed")) {
          notify(tRef.current("recovery.saveFailed", { name: nameById.get(f.id) ?? "" }));
        }
      }
    }, 45_000);
    return () => window.clearInterval(tm);
  }, [anyTabDirty, busyRef, docRef, notify, snaps, tRef, tabsRef]);

  const restoreRecovery = useCallback(async () => {
    const list = recoveryItems;
    setRecoveryItems([]);
    const { restored, kept } = await restoreDrafts(list, {
      load: (id) => window.papyrus.recoveryLoad(id),
      open: (d) =>
        task(tRef.current("state.opening"), () =>
          openInNewTab({ path: null, name: d.name, bytes: d.bytes }, { unsaved: true }),
        ),
      // Atomically transfer draft ownership on disk (zero IPC byte bounce, zero duplicate/missing crash window).
      adopt: (oldId, tab, d) =>
        window.papyrus.recoveryAdopt({
          oldId,
          newId: draftIdFor(SESSION_KEY, tab),
          name: d.name,
          origPath: d.origPath,
        }),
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
