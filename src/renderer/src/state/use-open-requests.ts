import { useEffect, useRef } from "react";
import type { DocumentState } from "./use-document-state.ts";
import type { FileActions } from "./use-file-actions.ts";
import type { Language } from "./use-language.ts";
import type { Tasks } from "./use-tasks.ts";

/** Files that arrive from outside the window. */
export function useOpenRequests(state: DocumentState, language: Language, tasks: Tasks, fileActions: FileActions) {
  const { occupied } = state;
  const { tRef } = language;
  const { notify } = tasks;
  const { openFile } = fileActions;

  // file passed on the command line, and PDFs opened from Explorer with PapyrusPDF already open
  const openRef = useRef(openFile);
  openRef.current = openFile;
  useEffect(() => {
    window.papyrus.takePendingPath().then((p) => {
      if (p) openRef.current(p);
    });
    return window.papyrus.onOpenPath((p) => {
      if (occupied()) {
        notify(tRef.current("state.busyOpenExternal", { name: p.split(/[\\/]/).pop() ?? p }));
        return;
      }
      openRef.current(p);
    });
  }, [notify, occupied, tRef]);
}
