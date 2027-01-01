import { useCallback } from "react";
import { draftIdFor } from "../../../shared/recovery-ids.ts";
import { disposeDoc, engine, engineAt } from "../api.ts";
import { shouldWarnBeforeSave } from "../rewrite-guard.ts";
import type { InFile } from "../state.tsx";
import { baseName, errText, SESSION_KEY, samePath } from "./helpers.ts";
import type { Dialogs } from "./use-dialogs.ts";
import type { DocumentActions } from "./use-document-actions.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { Language } from "./use-language.ts";
import type { Tabs } from "./use-tabs.ts";
import type { Tasks } from "./use-tasks.ts";

/** Opening and saving files. */
export function useFileActions(
  state: DocumentState,
  language: Language,
  dialogs: Dialogs,
  tasks: Tasks,
  documentActions: DocumentActions,
  tabActions: Tabs,
) {
  const { doc, setDoc, page, nextId, tabsRef, docRef, revSeq } = state;
  const { tRef } = language;
  const { ask, confirmRewrite } = dialogs;
  const { notify, task } = tasks;
  const { apply } = documentActions;
  const { switchTab, loaded } = tabActions;

  /**
   * Opens bytes in a new tab (asking for the password, if need be). Returns the tab's id, or null if given up.
   * `unsaved`: the bytes are in no file of the person's yet (a recovery draft), so closing must ask.
   */
  const openInNewTab = useCallback(
    async (f: InFile, { unsaved = false } = {}): Promise<number | null> => {
      const id = nextId.current++;
      const e = engineAt(id);
      try {
        let info = await e.open(f.bytes, baseName(f.name));
        // Only query needsPassword() when open() returned the pending-password stub (encrypted with 0 pages).
        if (info.encrypted && info.pageCount === 0 && (await e.needsPassword())) {
          for (;;) {
            const pw = await ask({
              kind: "password",
              title: tRef.current("state.protectedTitle"),
              message: tRef.current("state.protectedMsg", { name: f.name }),
            });
            if (pw === null) {
              disposeDoc(id).catch(() => {});
              return null;
            }
            try {
              info = await e.unlock(pw);
              break;
            } catch {
              notify(tRef.current("state.wrongPassword"));
            }
          }
        }
        if (unsaved) info = await e.markModified();
        await loaded(id, f.name, f.path, info);
        return id;
      } catch (err) {
        disposeDoc(id).catch(() => {});
        throw err;
      }
    },
    [ask, notify, loaded, nextId, tRef],
  );

  const openData = useCallback(
    async (f: InFile) => {
      // the same file already open: only brings its tab to the front
      const open = tabsRef.current.find((x) => samePath(x.path, f.path));
      if (open) {
        switchTab(open.id);
        return;
      }
      await task(tRef.current("state.opening"), () => openInNewTab(f));
    },
    [task, openInNewTab, switchTab, tRef, tabsRef],
  );

  const openFile = useCallback(
    async (path?: string) => {
      if (path) {
        const open = tabsRef.current.find((x) => samePath(x.path, path));
        if (open) {
          switchTab(open.id);
          return;
        }
      }
      let f: InFile | undefined;
      try {
        f = path ? await window.papyrus.readFile(path) : (await window.papyrus.openDialog())[0];
      } catch {
        notify(tRef.current("state.readErr", { target: path ?? tRef.current("state.theFile") }));
        if (path) window.papyrus.recentRemove(path).catch(() => {});
        return;
      }
      if (f) await openData(f);
    },
    [openData, notify, switchTab, tRef, tabsRef],
  );

  const adoptFile = useCallback(
    async (path: string, bytes: Uint8Array, password?: string) => {
      const d = docRef.current;
      if (!d) return;
      const name = path.split(/[\\/]/).pop()!;
      // with no password given, the engine uses that of the current document (e.g. compressed copy of a protected PDF)
      const info = await engine.reopen(bytes, baseName(name), password);
      await loaded(d.id, name, path, info, Math.max(0, page));
    },
    [loaded, page, docRef],
  );

  /** Before saving a signed document that must be rewritten, warn; false means Cancel (nothing is written). */
  const confirmSignedSave = useCallback(async () => {
    const [signed, mode] = await Promise.all([engine.hasSignatures(), engine.saveMode()]);
    return !shouldWarnBeforeSave(signed, mode) || (await confirmRewrite("save"));
  }, [confirmRewrite]);

  const save = useCallback(
    async (as = false) => {
      if (!doc) return;
      try {
        if (!(await confirmSignedSave())) return;
      } catch (e) {
        notify(tRef.current("common.errorPrefix", { msg: errText(e) }));
        return;
      }
      let path = doc.path;
      if (as || !path) path = await window.papyrus.saveDialog(doc.path ?? doc.name);
      if (!path) return;
      const target = path;
      await task(tRef.current("common.saving"), async () => {
        // Checks that the target can be written BEFORE calling engine.save()
        try {
          await window.papyrus.checkWritable(target);
        } catch (e) {
          throw new Error(tRef.current("state.writeErr", { target, err: errText(e) }));
        }
        let bytes: Uint8Array;
        try {
          bytes = await engine.save();
        } catch (e) {
          // MuPDF could not append to this signed file: the engine now plans a rewrite and changed
          // nothing. Warn as for any rewrite; Cancel leaves the file on disk untouched.
          if ((await engine.saveMode()) !== "rewrite") throw e;
          if (!(await confirmSignedSave())) return;
          bytes = await engine.save();
        }
        const name = target.split(/[\\/]/).pop()!;
        try {
          await window.papyrus.writeFile(target, bytes);
        } catch (e) {
          apply(await engine.markModified());
          throw new Error(tRef.current("state.writeErr", { target, err: errText(e) }));
        }
        await engine.setTitle(baseName(name));
        const info = await engine.info();
        setDoc((d) => (d ? { ...d, path: target, name, info, rev: ++revSeq.current } : d));
        await window.papyrus.recentAdd(target).catch(() => 0);
        window.papyrus.recentPage(target, page);
        window.papyrus.recoveryDelete(draftIdFor(SESSION_KEY, doc.id)).catch(() => {});
        notify(tRef.current("state.savedIn", { target }));
      });
    },
    [doc, task, notify, page, apply, confirmSignedSave, revSeq, setDoc, tRef],
  );

  return { openInNewTab, openData, openFile, adoptFile, save };
}

export type FileActions = ReturnType<typeof useFileActions>;
