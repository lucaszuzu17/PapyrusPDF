import { useCallback } from "react";
import { type DocInfo, engine } from "../api.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { Language } from "./use-language.ts";
import type { Preferences } from "./use-preferences.ts";
import type { Tasks } from "./use-tasks.ts";

/** Changes to the front document, and moving around in it. */
export function useDocumentActions(state: DocumentState, language: Language, preferences: Preferences, tasks: Tasks) {
  const { doc, setDoc, page, setPage, setZoomRaw, setGotoSignal, setScanned, docRef, revSeq, viewportWidth } = state;
  const { tRef } = language;
  const { layout } = preferences;
  const { task } = tasks;

  const setZoom = useCallback(
    (z: number | ((z: number) => number)) =>
      setZoomRaw((old) => Math.min(6, Math.max(0.2, typeof z === "function" ? z(old) : z))),
    [setZoomRaw],
  );

  const refreshScanned = useCallback(async () => {
    setScanned(await engine.scannedPages().catch(() => [] as number[]));
  }, [setScanned]);

  const apply = useCallback(
    (info: DocInfo) => {
      // pages came in or went out: the list of scanned pages changed indexes
      if (docRef.current && docRef.current.info.pageCount !== info.pageCount) refreshScanned();
      setDoc((d) => (d ? { ...d, info, rev: ++revSeq.current } : d));
      setPage((p) => Math.max(0, Math.min(p, info.pageCount - 1)));
    },
    [refreshScanned, docRef, revSeq, setDoc, setPage],
  );

  const mutate = useCallback(
    async (label: string, fn: () => Promise<DocInfo | { info: DocInfo }>) => {
      const r = await task(label, fn);
      if (!r) return false;
      apply("info" in r && !("pageCount" in r) ? r.info : (r as DocInfo));
      return true;
    },
    [task, apply],
  );

  /** Reads the document's state again (after exports, which restart the undo history). */
  const refresh = useCallback(async () => {
    if (!docRef.current) return;
    try {
      apply(await engine.info());
    } catch {
      /* document closed along the way */
    }
  }, [apply, docRef]);

  /** Forces the visible pages to render again (e.g. when switching OCG layers). */
  const rerender = useCallback(() => {
    setDoc((d) => (d ? { ...d, rev: ++revSeq.current } : d));
  }, [revSeq, setDoc]);

  const goTo = useCallback(
    (p: number) => {
      setPage(p);
      setGotoSignal((s) => ({ page: p, n: s.n + 1 }));
    },
    [setGotoSignal, setPage],
  );

  const fitWidth = useCallback(() => {
    const pages = doc?.info.pages ?? [];
    const w = pages[page]?.width ?? 612;
    // in two-page view, the whole pair fits (the left page is the one with an even index)
    const pair =
      layout === "double"
        ? (pages[page - (page % 2)]?.width ?? w) + (pages[page - (page % 2) + 1]?.width ?? w) + 16
        : w;
    setZoom((viewportWidth.current - 64) / pair);
  }, [doc, page, layout, setZoom, viewportWidth]);

  const undo = useCallback(() => mutate(tRef.current("state.undoing"), engine.undo), [mutate, tRef]);
  const redo = useCallback(() => mutate(tRef.current("state.redoing"), engine.redo), [mutate, tRef]);

  return { setZoom, refreshScanned, apply, mutate, refresh, rerender, goTo, fitWidth, undo, redo };
}

export type DocumentActions = ReturnType<typeof useDocumentActions>;
