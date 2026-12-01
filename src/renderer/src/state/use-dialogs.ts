import { useCallback, useEffect } from "react";
import { setRewriteConfirm } from "../api.ts";
import type { FormValues } from "../state.tsx";
import type { Ctx, Dialog } from "./types.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { Language } from "./use-language.ts";

/** The app's own dialogs, one at a time. */
export function useDialogs(state: DocumentState, language: Language) {
  const { dialog, setDialog, dialogRef } = state;
  const { tRef } = language;

  const ask = useCallback(
    (d: Omit<Dialog, "resolve">) =>
      new Promise<string | null>((resolve) => {
        // a new dialog on top of another: the one before is answered as cancelled (nobody waits forever)
        dialogRef.current?.resolve(null);
        const next = { ...d, resolve };
        dialogRef.current = next;
        setDialog(next);
      }),
    [dialogRef, setDialog],
  );
  const closeDialog = useCallback(
    (v: string | null) => {
      dialog?.resolve(v);
      setDialog(null);
    },
    [dialog, setDialog],
  );
  const askForm = useCallback<Ctx["askForm"]>(
    async (d) => {
      const r = await ask({ kind: "form", ...d });
      return r === null ? null : (JSON.parse(r) as FormValues);
    },
    [ask],
  );

  /**
   * The warning before something that breaks the digital signatures of a signed document: before a
   * rewriting action (`when: "action"`) or before a save that must rewrite the file (`when: "save"`).
   * Resolves true for Continue, false for Cancel.
   */
  const confirmRewrite = useCallback(
    async (when: "action" | "save") =>
      (await ask({
        kind: "confirm",
        title: tRef.current("sig.rewriteTitle"),
        message: tRef.current(when === "save" ? "sig.rewriteSaveMsg" : "sig.rewriteActionMsg"),
        okLabel: tRef.current("sig.rewriteContinue"),
      })) !== null,
    [ask, tRef],
  );
  useEffect(() => {
    setRewriteConfirm(() => confirmRewrite("action"));
    return () => setRewriteConfirm(null);
  }, [confirmRewrite]);

  return { ask, closeDialog, askForm, confirmRewrite };
}

export type Dialogs = ReturnType<typeof useDialogs>;
