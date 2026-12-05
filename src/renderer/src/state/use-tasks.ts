import { useCallback } from "react";
import { isRewriteCancelled } from "../rewrite-guard.ts";
import { errText } from "./helpers.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { Language } from "./use-language.ts";

/** Notices, and the operations that keep the app busy. */
export function useTasks(state: DocumentState, language: Language) {
  const { setToast, toastTimer, busyRef, setBusy, setProgress } = state;
  const { tRef } = language;

  const notify = useCallback(
    (m: string) => {
      setToast(m);
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 5000);
    },
    [setToast, toastTimer],
  );

  const task = useCallback(
    async <T>(label: string, fn: () => Promise<T>) => {
      busyRef.current++;
      setBusy(label);
      try {
        return await fn();
      } catch (e) {
        // Cancel on the signature warning: nothing changed, so there is nothing to report.
        if (isRewriteCancelled(e)) return undefined;
        notify(tRef.current("common.errorPrefix", { msg: errText(e) }));
        return undefined;
      } finally {
        if (--busyRef.current === 0) {
          setBusy(null);
          setProgress(null);
        }
      }
    },
    [notify, busyRef, setBusy, setProgress, tRef],
  );

  return { notify, task };
}

export type Tasks = ReturnType<typeof useTasks>;
