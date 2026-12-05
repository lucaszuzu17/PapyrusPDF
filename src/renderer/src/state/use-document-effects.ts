import { useEffect } from "react";
import type { DocumentState } from "./use-document-state.ts";

/** Keeps the tab bar, the window title and the recent files in step with the front document. */
export function useDocumentEffects(state: DocumentState) {
  const { doc, tabs, setTabs, page, setProgress } = state;

  // the front tab shows in the bar its name and whether there are changes
  useEffect(() => {
    if (!doc) return;
    setTabs((ts) => {
      const tab = ts.find((x) => x.id === doc.id);
      if (!tab || (tab.name === doc.name && tab.path === doc.path && tab.dirty === doc.info.dirty)) return ts;
      return ts.map((x) => (x.id === doc.id ? { ...x, name: doc.name, path: doc.path, dirty: doc.info.dirty } : x));
    });
  }, [doc, setTabs]);

  // window title and notice of unsaved changes (of any tab)
  useEffect(() => {
    const anyDirty = !!doc?.info.dirty || tabs.some((x) => x.dirty && x.id !== doc?.id);
    window.papyrus.setState({
      dirty: anyDirty,
      doc: doc?.id ?? 0,
      title: doc ? `${doc.info.dirty ? "• " : ""}${doc.name} — PapyrusPDF` : "PapyrusPDF",
    });
  }, [doc, tabs]);

  // remembers the page each file was at
  const docPath = doc?.path ?? null;
  useEffect(() => {
    if (!docPath) return;
    const tm = window.setTimeout(() => window.papyrus.recentPage(docPath, page), 600);
    return () => window.clearTimeout(tm);
  }, [docPath, page]);

  // progress of the engine's long operations (printing, exports)
  useEffect(() => window.papyrus.onProgress((p) => setProgress({ done: p.done, total: p.total })), [setProgress]);
}
