import { useCallback } from "react";
import { engine } from "../api.ts";
import { ocrLangOptions } from "./ocr-lang.ts";
import type { DocumentActions } from "./use-document-actions.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { Language } from "./use-language.ts";
import type { Preferences } from "./use-preferences.ts";
import type { Tasks } from "./use-tasks.ts";

/** Searching the text, and recognising the text of scanned pages. */
export function useSearchOcr(
  state: DocumentState,
  language: Language,
  preferences: Preferences,
  tasks: Tasks,
  documentActions: DocumentActions,
) {
  const { doc, docRef, setSearch, setScanned, setOcrProgress } = state;
  const { tRef, langRef } = language;
  const { ocrLang, ocrQuality, ocrCleanup } = preferences;
  const { notify, task } = tasks;
  const { apply, refreshScanned, goTo } = documentActions;

  const runSearch = useCallback(
    async (q: string) => {
      if (!doc) return;
      const hits = (await task(tRef.current("state.searching"), () => engine.search(q))) ?? [];
      setSearch({ query: q, hits, active: hits.length ? 0 : -1 });
      if (hits.length) goTo(hits[0].page);
      else if (q.trim()) notify(tRef.current("state.noResults"));
    },
    [doc, task, goTo, notify, setSearch, tRef],
  );

  const stepSearch = useCallback(
    (d: number) => {
      setSearch((s) => {
        if (!s.hits.length) return s;
        const active = (s.active + d + s.hits.length) % s.hits.length;
        goTo(s.hits[active].page);
        return { ...s, active };
      });
    },
    [goTo, setSearch],
  );

  const runOcr = useCallback(
    async (which: number[] | "scanned") => {
      if (!docRef.current) return;
      let pages: number[];
      if (which === "scanned") {
        pages = await engine.scannedPages().catch(() => [] as number[]);
        setScanned(pages);
        if (!pages.length) {
          notify(tRef.current("state.noScanned"));
          return;
        }
      } else {
        const n = docRef.current.info.pageCount;
        pages = which.filter((p) => p >= 0 && p < n);
      }
      if (!pages.length) return;
      const opts = ocrLangOptions(langRef.current);
      const ocrLabel = opts.find((l) => l.value === ocrLang)?.label ?? ocrLang;
      setOcrProgress({ done: 0, total: pages.length });
      const off = window.papyrus.onOcrProgress((p) => setOcrProgress({ done: p.done, total: p.total }));
      try {
        const quality = tRef.current(
          ocrQuality === "neural"
            ? "state.ocrQualNeural"
            : ocrQuality === "best"
              ? "state.ocrQualBest"
              : "state.ocrQualFast",
        );
        const r = await task(
          tRef.current("state.ocrTask", { lang: ocrLabel.toLowerCase(), quality, n: pages.length }),
          () => engine.ocrPages(pages, ocrLang, 300, ocrQuality, ocrCleanup),
        );
        if (r) {
          apply(r.info);
          const extrasList = [
            r.oriented ? tRef.current("state.ocrOriented", { n: r.oriented }) : "",
            r.deskewed ? tRef.current("state.ocrDeskewed", { n: r.deskewed }) : "",
            r.enhanced ? tRef.current("state.ocrEnhanced", { n: r.enhanced }) : "",
          ]
            .filter(Boolean)
            .join(", ");
          notify(tRef.current("state.ocrDone", { words: r.words, extras: extrasList ? ` (${extrasList})` : "" }));
        } else if (docRef.current) {
          try {
            apply(await engine.info());
          } catch {
            /* document closed */
          }
        }
        await refreshScanned();
      } finally {
        off();
        setOcrProgress(null);
      }
    },
    [
      task,
      apply,
      notify,
      refreshScanned,
      ocrLang,
      ocrQuality,
      ocrCleanup,
      docRef,
      langRef,
      setOcrProgress,
      setScanned,
      tRef,
    ],
  );

  return { runSearch, stepSearch, runOcr };
}
