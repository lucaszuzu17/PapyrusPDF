import { useCallback, useEffect, useRef } from "react";
import { draftIdFor } from "../../../shared/recovery-ids.ts";
import { type DocInfo, disposeDoc, engineAt, setEngineDoc } from "../api.ts";
import { tts } from "../tts.ts";
import { SESSION_KEY } from "./helpers.ts";
import type { TabSnap } from "./types.ts";
import type { Dialogs } from "./use-dialogs.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { Language } from "./use-language.ts";
import type { Tasks } from "./use-tasks.ts";

/** The document tabs. */
export function useTabs(state: DocumentState, language: Language, dialogs: Dialogs, tasks: Tasks) {
  const {
    setHomeOpen,
    setDoc,
    setPage,
    setZoomRaw,
    setSearch,
    setScanned,
    setSelectedPages,
    setView,
    setGotoSignal,
    setTabs,
    setTool,
    docRef,
    tabsRef,
    cur,
    snaps,
    revSeq,
    viewportWidth,
    occupied,
  } = state;
  const { tRef } = language;
  const { ask } = dialogs;
  const { notify } = tasks;
  const scanTimers = useRef(new Map<number, number>());

  useEffect(() => {
    const timers = scanTimers.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  // ---------- tabs ----------

  /** Shows a kept tab (or the one that has just opened). */
  const show = useCallback(
    (s: TabSnap) => {
      setEngineDoc(s.doc.id);
      setHomeOpen(false);
      setDoc(s.doc);
      setPage(s.page);
      setZoomRaw(s.zoom);
      setSearch(s.search);
      setScanned(s.scanned);
      setSelectedPages(s.selectedPages);
      setView(s.view);
      setGotoSignal((g) => ({ page: s.page, n: g.n + 1 }));
    },
    [setDoc, setGotoSignal, setHomeOpen, setPage, setScanned, setSearch, setSelectedPages, setView, setZoomRaw],
  );

  /** Keeps the state of the front tab before another takes its place. */
  const stash = useCallback(() => {
    const d = docRef.current;
    if (d) snaps.current.set(d.id, { doc: d, ...cur.current });
  }, [cur, docRef, snaps]);

  const switchTab = useCallback(
    (id: number) => {
      setHomeOpen(false);
      if (docRef.current?.id === id) return;
      if (occupied()) {
        notify(tRef.current("state.busySwitchTab"));
        return;
      }
      const s = snaps.current.get(id);
      if (!s) return;
      tts.stop();
      stash();
      snaps.current.delete(id);
      show(s);
    },
    [notify, stash, show, occupied, docRef, setHomeOpen, snaps, tRef],
  );

  const cycleTab = useCallback(
    (d: number) => {
      const list = tabsRef.current;
      if (list.length < 2 || !docRef.current) return;
      const i = list.findIndex((x) => x.id === docRef.current!.id);
      switchTab(list[(i + d + list.length) % list.length].id);
    },
    [switchTab, docRef, tabsRef],
  );

  const closeTab = useCallback(
    async (id: number) => {
      if (occupied()) {
        notify(tRef.current("state.busyCloseTab"));
        return;
      }
      const tab = tabsRef.current.find((x) => x.id === id);
      if (!tab) return;
      const dirty = docRef.current?.id === id ? docRef.current.info.dirty : tab.dirty;
      if (
        dirty &&
        (await ask({
          kind: "confirm",
          title: tRef.current("state.unsavedTitle"),
          okLabel: tRef.current("state.unsavedOk"),
          message: tRef.current("state.unsavedMsg", { name: tab.name }),
        })) === null
      )
        return;
      const list = tabsRef.current;
      const i = list.findIndex((x) => x.id === id);
      const rest = list.filter((x) => x.id !== id);
      const pendingScan = scanTimers.current.get(id);
      if (pendingScan !== undefined) {
        window.clearTimeout(pendingScan);
        scanTimers.current.delete(id);
      }
      setTabs(rest);
      snaps.current.delete(id);
      if (docRef.current?.id === id) {
        tts.stop();
        const next = rest[Math.min(i, rest.length - 1)];
        const s = next ? snaps.current.get(next.id) : undefined;
        if (s) {
          snaps.current.delete(next!.id);
          show(s);
        } else {
          setEngineDoc(0);
          setDoc(null);
          setSearch({ query: "", hits: [], active: -1 });
          setScanned([]);
          setSelectedPages([]);
          setView("read");
        }
      }
      disposeDoc(id).catch(() => {});
      window.papyrus.recoveryDelete(draftIdFor(SESSION_KEY, id)).catch(() => {});
    },
    [
      ask,
      notify,
      show,
      occupied,
      docRef,
      setDoc,
      setScanned,
      setSearch,
      setSelectedPages,
      setTabs,
      setView,
      snaps,
      tRef,
      tabsRef,
    ],
  );

  /** The document is already open in the engine (`id`): shows it in a tab (new, or the same one for `adoptFile`). */
  const loaded = useCallback(
    async (id: number, name: string, path: string | null, info: DocInfo, keepPage?: number) => {
      const start = Math.max(0, Math.min(keepPage ?? 0, Math.max(0, info.pageCount - 1)));
      if (docRef.current?.id !== id) stash();
      setTabs((ts) =>
        ts.some((x) => x.id === id)
          ? ts.map((x) => (x.id === id ? { id, name, path, dirty: info.dirty } : x))
          : [...ts, { id, name, path, dirty: info.dirty }],
      );
      const first = info.pages[start];
      const z =
        first && keepPage === undefined
          ? Math.min(1.6, Math.max(0.5, (viewportWidth.current - 64) / first.width))
          : cur.current.zoom;
      const docRev = ++revSeq.current;
      const docGen = ++revSeq.current;
      show({
        doc: { id, path, name, info, rev: docRev, gen: docGen },
        page: start,
        zoom: z,
        search: { query: "", hits: [], active: -1 },
        scanned: [],
        selectedPages: [],
        view: "read",
      });
      setTool((tl) => (tl === "hand" ? tl : "select"));

      // Register in recent files without blocking first paint; restore remembered page if still on initial page.
      if (path) {
        window.papyrus
          .recentAdd(path)
          .then((last) => {
            if (keepPage !== undefined || !Number.isInteger(last) || last <= 0 || info.pageCount <= 1) return;
            const remembered = Math.max(0, Math.min(last, info.pageCount - 1));
            if (remembered === start) return;
            if (docRef.current?.id === id && docRef.current.gen === docGen) {
              if (cur.current.page !== start) return;
              setPage(remembered);
              setGotoSignal((g) => ({ page: remembered, n: g.n + 1 }));
            } else {
              const stashed = snaps.current.get(id);
              if (stashed && stashed.doc.gen === docGen && stashed.page === start) {
                stashed.page = remembered;
              }
            }
          })
          .catch(() => {});
      }

      // Defer scanned-page detection until after first visible page renders; ignore stale results if tab changed.
      const prevTimer = scanTimers.current.get(id);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      const timer = window.setTimeout(() => {
        scanTimers.current.delete(id);
        const stillLive =
          (docRef.current?.id === id && docRef.current.gen === docGen) || snaps.current.get(id)?.doc.gen === docGen;
        if (!stillLive) return;
        engineAt(id)
          .scannedPages()
          .then((sc) => {
            if (docRef.current?.id === id && docRef.current.gen === docGen) {
              setScanned(sc);
            } else {
              const stashed = snaps.current.get(id);
              if (stashed && stashed.doc.gen === docGen) stashed.scanned = sc;
            }
          })
          .catch(() => {});
      }, 60);
      scanTimers.current.set(id, timer);
    },
    [stash, show, cur, docRef, revSeq, setGotoSignal, setPage, setScanned, setTabs, setTool, snaps, viewportWidth],
  );

  return { switchTab, cycleTab, closeTab, loaded };
}

export type Tabs = ReturnType<typeof useTabs>;
