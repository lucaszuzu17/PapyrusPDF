import { useCallback, useRef, useState } from "react";
import type { CompareReport } from "../api.ts";
import type { FileSection, OpenDoc, OverlayImage, Panel, RGB, Stamp, TabItem, Tool, View } from "../state.tsx";
import type { Dialog, SearchState, TabSnap } from "./types.ts";

/** Everything on screen: the tabs, the front document and what is open around it. */
export function useDocumentState() {
  const [doc, setDoc] = useState<OpenDoc | null>(null);
  const [tabs, setTabs] = useState<TabItem[]>([]);
  const [fileMenuOpen, setFileMenuOpenRaw] = useState(false);
  const [fileMenuSection, setFileMenuSection] = useState<FileSection>("open");
  const setFileMenuOpen = useCallback((on: boolean, section?: FileSection) => {
    if (on) setFileMenuSection(section ?? "open");
    setFileMenuOpenRaw(on);
  }, []);
  const [printOpen, setPrintOpen] = useState(false);
  const [homeOpen, setHomeOpen] = useState(false);
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState<RGB>([1, 0.85, 0]);
  const [zoom, setZoomRaw] = useState(1);
  const [page, setPage] = useState(0);
  const [gotoSignal, setGotoSignal] = useState({ page: 0, n: 0 });
  const [view, setView] = useState<View>("read");
  const [measureScale, setMeasureScale] = useState(1);
  const [overlayImg, setOverlayImg] = useState<OverlayImage | null>(null);
  const [compareReport, setCompareReport] = useState<CompareReport | null>(null);
  const [panel, setPanel] = useState<Panel>("pages");
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [search, setSearch] = useState<SearchState>({ query: "", hits: [], active: -1 });
  const [stamp, setStamp] = useState<Stamp | null>(null);
  const [recoveryItems, setRecoveryItems] = useState<
    { id: string; name: string; origPath: string | null; savedAt: number }[]
  >([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [scanned, setScanned] = useState<number[]>([]);
  const [ocrProgress, setOcrProgress] = useState<{ done: number; total: number } | null>(null);
  const [ocrDocId, setOcrDocId] = useState<number | null>(null);
  const [ocrLabel, setOcrLabel] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const viewportWidth = useRef(1000);
  const toastTimer = useRef<number>(0);
  const docRef = useRef<OpenDoc | null>(null);
  docRef.current = doc;
  const ocrDocIdRef = useRef<number | null>(null);
  ocrDocIdRef.current = ocrDocId;
  const tabsRef = useRef<TabItem[]>([]);
  tabsRef.current = tabs;
  // the state of the front tab, to keep it when switching tabs
  const cur = useRef<Omit<TabSnap, "doc">>({ page, zoom, search, scanned, selectedPages, view });
  cur.current = { page, zoom, search, scanned, selectedPages, view };
  const snaps = useRef(new Map<number, TabSnap>()); // tabs that are not in front
  const nextId = useRef(1);
  const revSeq = useRef(0); // single counter of revisions and documents
  const busyRef = useRef(0); // operations in progress (outside actions wait for them to end)
  const dialogRef = useRef<Dialog | null>(null);
  dialogRef.current = dialog;
  /** Is there an operation or a dialog in progress? (dragging/opening from outside waits) */
  const occupied = useCallback(() => busyRef.current > 0 || dialogRef.current !== null, []);

  return {
    doc,
    setDoc,
    tabs,
    setTabs,
    fileMenuOpen,
    fileMenuSection,
    setFileMenuSection,
    setFileMenuOpen,
    printOpen,
    setPrintOpen,
    homeOpen,
    setHomeOpen,
    tool,
    setTool,
    color,
    setColor,
    zoom,
    setZoomRaw,
    page,
    setPage,
    gotoSignal,
    setGotoSignal,
    view,
    setView,
    measureScale,
    setMeasureScale,
    overlayImg,
    setOverlayImg,
    compareReport,
    setCompareReport,
    panel,
    setPanel,
    selectedPages,
    setSelectedPages,
    search,
    setSearch,
    stamp,
    setStamp,
    recoveryItems,
    setRecoveryItems,
    busy,
    setBusy,
    toast,
    setToast,
    progress,
    setProgress,
    scanned,
    setScanned,
    ocrProgress,
    setOcrProgress,
    ocrDocId,
    setOcrDocId,
    ocrDocIdRef,
    ocrLabel,
    setOcrLabel,
    dialog,
    setDialog,
    viewportWidth,
    toastTimer,
    docRef,
    tabsRef,
    cur,
    snaps,
    nextId,
    revSeq,
    busyRef,
    dialogRef,
    occupied,
  };
}

export type DocumentState = ReturnType<typeof useDocumentState>;
