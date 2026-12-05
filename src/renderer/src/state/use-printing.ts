import { useCallback } from "react";
import type { PrintJobOptions } from "../../../shared/print-types.ts";
import { engineDoc } from "../api.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { Language } from "./use-language.ts";
import type { Tasks } from "./use-tasks.ts";

/** Printing. */
export function usePrinting(state: DocumentState, language: Language, tasks: Tasks) {
  const { docRef, setFileMenuOpen, setPrintOpen } = state;
  const { tRef } = language;
  const { notify, task } = tasks;

  const executePrint = useCallback(
    async (opts: PrintJobOptions) => {
      if (!docRef.current) return undefined;
      const id = engineDoc();
      const r = await task(tRef.current("state.printing"), () => window.papyrus.print(id, opts));
      if (r && !r.ok && r.reason && !/cancel/i.test(r.reason))
        notify(tRef.current("state.printErr", { reason: r.reason }));
      return r;
    },
    [task, notify, docRef, tRef],
  );

  const printDoc = useCallback(async () => {
    if (!docRef.current) return;
    if (await window.papyrus.isE2e().catch(() => false)) {
      const id = engineDoc();
      const r = await task(tRef.current("state.printing"), () => window.papyrus.print(id));
      if (r && !r.ok && r.reason && !/cancel/i.test(r.reason))
        notify(tRef.current("state.printErr", { reason: r.reason }));
      return;
    }
    setFileMenuOpen(false);
    setPrintOpen(true);
  }, [task, notify, setFileMenuOpen, docRef, setPrintOpen, tRef]);

  return { executePrint, printDoc };
}
