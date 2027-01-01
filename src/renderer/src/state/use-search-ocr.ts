import { useCallback, useRef } from "react";
import { type DocInfo, engine, engineAt } from "../api.ts";
import { isRewriteCancelled } from "../rewrite-guard.ts";
import { errText } from "./helpers.ts";
import { ocrLangOptions } from "./ocr-lang.ts";
import type { DocumentActions } from "./use-document-actions.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { Language } from "./use-language.ts";
import type { Preferences } from "./use-preferences.ts";
import type { Tasks } from "./use-tasks.ts";

function isOcrCancelError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  if (name === "OcrCancelledError") return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /OcrCancelledError/i.test(msg);
}

/** Searching the text, and recognising the text of scanned pages (per-tab, non-blocking, cancellable). */
export function useSearchOcr(
  state: DocumentState,
  language: Language,
  preferences: Preferences,
  tasks: Tasks,
  documentActions: DocumentActions,
) {
  const {
    doc,
    docRef,
    snaps,
    revSeq,
    setTabs,
    setSearch,
    setScanned,
    setOcrProgress,
    setOcrDocId,
    ocrDocIdRef,
    setOcrLabel,
  } = state;
  const { tRef, langRef } = language;
  const { ocrLang, ocrQuality, ocrCleanup } = preferences;
  const { notify, task } = tasks;
  const { apply, goTo } = documentActions;
  const cancelledRef = useRef(false);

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

  /** Applies updated DocInfo (and optional scanned list) to the tab that ran OCR, whether in front or stashed. */
  const applyToTab = useCallback(
    (targetId: number, targetGen: number, info: DocInfo, scannedList?: number[]) => {
      if (docRef.current?.id === targetId && docRef.current.gen === targetGen) {
        apply(info);
        if (scannedList) setScanned(scannedList);
        return;
      }
      const snap = snaps.current.get(targetId);
      if (snap && snap.doc.gen === targetGen) {
        snaps.current.set(targetId, {
          ...snap,
          doc: { ...snap.doc, info, rev: ++revSeq.current },
          page: Math.max(0, Math.min(snap.page, info.pageCount - 1)),
          ...(scannedList ? { scanned: scannedList } : {}),
        });
        setTabs((ts) => ts.map((t) => (t.id === targetId ? { ...t, dirty: info.dirty } : t)));
      }
    },
    [apply, docRef, revSeq, setScanned, setTabs, snaps],
  );

  const cancelOcr = useCallback(async () => {
    const id = ocrDocIdRef.current;
    if (id === null) return;
    cancelledRef.current = true;
    try {
      await engineAt(id).cancelOcr();
    } catch {
      /* tab or worker already finished */
    }
  }, [ocrDocIdRef]);

  const runOcr = useCallback(
    async (which: number[] | "scanned") => {
      const target = docRef.current;
      if (!target || ocrDocIdRef.current !== null) return;
      const targetId = target.id;
      const targetGen = target.gen;
      const targetEngine = engineAt(targetId);

      let pages: number[];
      if (which === "scanned") {
        pages = await targetEngine.scannedPages().catch(() => [] as number[]);
        if (docRef.current?.id === targetId && docRef.current.gen === targetGen) setScanned(pages);
        if (!pages.length) {
          notify(tRef.current("state.noScanned"));
          return;
        }
      } else {
        const n = target.info.pageCount;
        pages = which.filter((p) => p >= 0 && p < n);
      }
      if (!pages.length) return;

      const opts = ocrLangOptions(langRef.current);
      const langLabel = opts.find((l) => l.value === ocrLang)?.label ?? ocrLang;
      const quality = tRef.current(
        ocrQuality === "neural"
          ? "state.ocrQualNeural"
          : ocrQuality === "best"
            ? "state.ocrQualBest"
            : "state.ocrQualFast",
      );
      const label = tRef.current("state.ocrTask", { lang: langLabel.toLowerCase(), quality, n: pages.length });

      cancelledRef.current = false;
      setOcrDocId(targetId);
      setOcrLabel(label);
      setOcrProgress({ done: 0, total: pages.length });
      const off = window.papyrus.onOcrProgress((p) => {
        if (ocrDocIdRef.current === targetId) setOcrProgress({ done: p.done, total: p.total });
      });

      const refreshTarget = async (knownInfo?: DocInfo) => {
        try {
          const info = knownInfo ?? (await targetEngine.info());
          const remaining = await targetEngine.scannedPages().catch(() => undefined);
          applyToTab(targetId, targetGen, info, remaining);
        } catch {
          /* document closed while OCR ran */
        }
      };

      try {
        const r = (await targetEngine.ocrPages(pages, ocrLang, 300, ocrQuality, ocrCleanup)) as {
          words: number;
          deskewed: number;
          enhanced: number;
          oriented: number;
          info: DocInfo;
          cancelled?: boolean;
        };
        if (cancelledRef.current || r.cancelled) {
          await refreshTarget(r.info);
          notify(tRef.current("ocr.cancelled"));
        } else {
          await refreshTarget(r.info);
          const extrasList = [
            r.oriented ? tRef.current("state.ocrOriented", { n: r.oriented }) : "",
            r.deskewed ? tRef.current("state.ocrDeskewed", { n: r.deskewed }) : "",
            r.enhanced ? tRef.current("state.ocrEnhanced", { n: r.enhanced }) : "",
          ]
            .filter(Boolean)
            .join(", ");
          notify(tRef.current("state.ocrDone", { words: r.words, extras: extrasList ? ` (${extrasList})` : "" }));
        }
      } catch (e) {
        if (isRewriteCancelled(e)) return;
        await refreshTarget();
        if (cancelledRef.current || isOcrCancelError(e)) {
          notify(tRef.current("ocr.cancelled"));
        } else {
          notify(tRef.current("common.errorPrefix", { msg: errText(e) }));
        }
      } finally {
        off();
        setOcrProgress(null);
        setOcrDocId(null);
        setOcrLabel(null);
      }
    },
    [
      applyToTab,
      docRef,
      langRef,
      notify,
      ocrCleanup,
      ocrDocIdRef,
      ocrLang,
      ocrQuality,
      setOcrDocId,
      setOcrLabel,
      setOcrProgress,
      setScanned,
      tRef,
    ],
  );

  return { runSearch, stepSearch, runOcr, cancelOcr };
}
