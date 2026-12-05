import { useCallback } from "react";
import { draftIdFor } from "../../../shared/recovery-ids.ts";
import { disposeDoc, type DocInfo, engineAt, setEngineDoc } from "../api.ts";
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
      // files from the disk enter the recent files and reopen at the page they were at
      const last = path ? await window.papyrus.recentAdd(path).catch(() => 0) : 0;
      const start = Math.max(0, Math.min(keepPage ?? last, info.pageCount - 1));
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
      const sc = await engineAt(id)
        .scannedPages()
        .catch(() => [] as number[]);
      show({
        doc: { id, path, name, info, rev: ++revSeq.current, gen: ++revSeq.current },
        page: start,
        zoom: z,
        search: { query: "", hits: [], active: -1 },
        scanned: sc,
        selectedPages: [],
        view: "read",
      });
      setTool((tl) => (tl === "hand" ? tl : "select"));
    },
    [stash, show, cur, docRef, revSeq, setTabs, setTool, viewportWidth],
  );

  return { switchTab, cycleTab, closeTab, loaded };
}

export type Tabs = ReturnType<typeof useTabs>;
