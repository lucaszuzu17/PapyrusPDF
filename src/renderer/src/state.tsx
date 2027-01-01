// Global state of the app and the actions that touch the document.
import { createContext, type ReactNode, useCallback, useContext, useMemo } from "react";
import type { DocInfo } from "./api.ts";
import type { Ctx } from "./state/types.ts";
import { useDialogs } from "./state/use-dialogs.ts";
import { useDocumentActions } from "./state/use-document-actions.ts";
import { useDocumentEffects } from "./state/use-document-effects.ts";
import { useDocumentState } from "./state/use-document-state.ts";
import { useFileActions } from "./state/use-file-actions.ts";
import { useFullScreen } from "./state/use-full-screen.ts";
import { useImageActions } from "./state/use-image-actions.ts";
import { useLanguage } from "./state/use-language.ts";
import { useOpenRequests } from "./state/use-open-requests.ts";
import { usePreferences } from "./state/use-preferences.ts";
import { usePrinting } from "./state/use-printing.ts";
import { useRecovery } from "./state/use-recovery.ts";
import { useSearchOcr } from "./state/use-search-ocr.ts";
import { useTabs } from "./state/use-tabs.ts";
import { useTasks } from "./state/use-tasks.ts";
import { useTheme } from "./state/use-theme.ts";

export type Tool =
  | "select"
  | "hand"
  | "highlight"
  | "underline"
  | "strikeout"
  | "note"
  | "freetext"
  | "ink"
  | "rect"
  | "ellipse"
  | "line"
  | "arrow"
  | "signature"
  | "stamp"
  | "redact"
  | "edittext"
  | "addtext"
  | "overlayimg"
  | "measure"
  | "link"
  | "addfield";

export type Panel = "pages" | "outline" | "comments" | "attachments" | "layers" | "search" | null;
export type RGB = [number, number, number];
export type View = "read" | "organize";
/** One page at a time (continuous scrolling) or two side by side. */
export type Layout = "single" | "double";
/** Visual filter of the page for comfortable reading (does not change the PDF). */
export type ReadMode = "normal" | "sepia" | "dark";
export type ThemePref = "auto" | "light" | "dark";
export type FileSection = "open" | "create" | "properties" | "export" | "appearance";

export interface OverlayImage {
  bytes: Uint8Array;
  width: number;
  height: number;
  name: string;
}

export interface OpenDoc {
  id: number; // document in the engine (one per tab)
  path: string | null;
  name: string;
  info: DocInfo;
  rev: number; // changes on each change → pages and lists reload (never repeats, not even between documents)
  gen: number; // changes on each document opened → the pages on screen are created anew
}

/** Tab in the tab bar. */
export interface TabItem {
  id: number;
  name: string;
  path: string | null;
  dirty: boolean;
}

/** File that comes from a dialog, from the disk or dragged to the window. */
export interface InFile {
  path: string | null;
  name: string;
  bytes: Uint8Array;
}

export interface FormField {
  id: string;
  label: string;
  type: "text" | "password" | "number" | "select" | "checkbox";
  value: string | boolean;
  options?: { value: string; label: string }[];
  placeholder?: string;
  span?: 2 | 3 | 6; // width on the 6-column grid (default 6 = whole row)
  showIf?: (v: FormValues) => boolean;
  /** Notice under the field, recomputed on each key typed (e.g. password strength; level 0–4 colours the bar). */
  note?: (v: FormValues) => { text: string; level?: number } | null;
  /** Button beside the label that fills fields in (e.g. generate a password). `reveal` shows the typed passwords. */
  action?: { label: string; run: (v: FormValues) => FormValues; reveal?: boolean };
}
export type FormValues = Record<string, string | boolean>;

/** Stamp ready to be placed on the page (transparent PNG). */
export interface Stamp {
  png: string;
  width: number;
  height: number;
  label: string;
}

export type AppCtx = Ctx & {
  ocrDocId: number | null;
  ocrLabel: string | null;
  cancelOcr: () => Promise<void>;
};

const C = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(C);

export function AppProvider({ children }: { children: ReactNode }) {
  // The hooks run in this order because their effects do: each one may use what the ones above it set up.
  const language = useLanguage();
  const { uiLangPref, lang, systemLang, t, setUiLang } = language;
  const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme();
  const preferences = usePreferences(lang);
  const {
    layout,
    setLayout,
    readMode,
    setReadMode,
    signature,
    setSignature,
    ocrLang,
    setOcrLang,
    ocrQuality,
    setOcrQuality,
    ocrCleanup,
    setOcrCleanup,
  } = preferences;
  const state = useDocumentState();
  const {
    doc,
    tabs,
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
    page,
    setPage,
    gotoSignal,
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
    stamp,
    setStamp,
    recoveryItems,
    busy,
    toast,
    progress,
    scanned,
    ocrProgress,
    ocrDocId,
    ocrDocIdRef,
    ocrLabel,
    dialog,
    viewportWidth,
  } = state;
  const { fullscreen, toggleFullScreen } = useFullScreen();
  const dialogs = useDialogs(state, language);
  const { ask, closeDialog, askForm } = dialogs;
  const tasks = useTasks(state, language);
  const { notify, task } = tasks;
  const documentActions = useDocumentActions(state, language, preferences, tasks);
  const { setZoom, mutate, refresh, rerender, goTo, fitWidth, undo, redo } = documentActions;
  const tabActions = useTabs(state, language, dialogs, tasks);
  const { switchTab, cycleTab, closeTab: rawCloseTab } = tabActions;
  const fileActions = useFileActions(state, language, dialogs, tasks, documentActions, tabActions);
  const { openData, openFile, adoptFile, save } = fileActions;
  const { mergeFiles, newFromImages, insertImages, openDropped } = useImageActions(
    state,
    language,
    dialogs,
    tasks,
    documentActions,
    tabActions,
    fileActions,
  );
  const { executePrint, printDoc } = usePrinting(state, language, tasks);
  const { runSearch, stepSearch, runOcr, cancelOcr } = useSearchOcr(
    state,
    language,
    preferences,
    tasks,
    documentActions,
  );
  // Closing the tab actively running OCR cancels its OCR job first; other tabs close freely.
  const closeTab = useCallback(
    async (id: number) => {
      if (ocrDocIdRef.current === id) await cancelOcr();
      await rawCloseTab(id);
    },
    [cancelOcr, ocrDocIdRef, rawCloseTab],
  );
  // Scope OCR busy state to the tab running OCR so switching to and reading another tab stays unblocked.
  const effectiveBusy = busy ?? (doc && ocrDocId === doc.id ? ocrLabel : null);
  useDocumentEffects(state);
  useOpenRequests(state, language, tasks, fileActions);
  const { restoreRecovery, dismissRecovery } = useRecovery(state, language, tasks, fileActions);

  const value = useMemo<AppCtx>(
    () => ({
      uiLangPref,
      lang,
      systemLang,
      setUiLang,
      t,
      theme,
      resolvedTheme,
      setTheme,
      toggleTheme,
      fileMenuOpen,
      fileMenuSection,
      setFileMenuSection,
      setFileMenuOpen,
      printOpen,
      setPrintOpen,
      homeOpen,
      setHomeOpen,
      doc,
      tabs,
      switchTab,
      closeTab,
      cycleTab,
      tool,
      setTool,
      color,
      setColor,
      zoom,
      setZoom,
      page,
      setPage,
      goTo,
      gotoSignal,
      view,
      setView,
      layout,
      setLayout,
      readMode,
      setReadMode,
      measureScale,
      setMeasureScale,
      overlayImg,
      setOverlayImg,
      compareReport,
      setCompareReport,
      fullscreen,
      toggleFullScreen,
      panel,
      setPanel,
      selectedPages,
      setSelectedPages,
      search,
      runSearch,
      stepSearch,
      signature,
      setSignature,
      stamp,
      setStamp,
      ocrLang,
      setOcrLang,
      ocrQuality,
      setOcrQuality,
      ocrCleanup,
      setOcrCleanup,
      recoveryItems,
      restoreRecovery,
      dismissRecovery,
      busy: effectiveBusy,
      toast,
      notify,
      progress,
      scanned,
      ocrProgress,
      ocrDocId,
      ocrLabel,
      cancelOcr,
      dialog,
      closeDialog,
      ask,
      askForm,
      openFile,
      openData,
      adoptFile,
      openDropped,
      save,
      mergeFiles,
      newFromImages,
      insertImages,
      printDoc,
      executePrint,
      refresh,
      rerender,
      undo,
      redo,
      mutate,
      task,
      runOcr,
      fitWidth,
      viewportWidth,
    }),
    [
      uiLangPref,
      lang,
      systemLang,
      setUiLang,
      t,
      theme,
      resolvedTheme,
      setTheme,
      toggleTheme,
      fileMenuOpen,
      fileMenuSection,
      setFileMenuOpen,
      printOpen,
      homeOpen,
      closeDialog,
      setLayout,
      setReadMode,
      setSignature,
      setOcrLang,
      setOcrQuality,
      setOcrCleanup,
      doc,
      tabs,
      switchTab,
      closeTab,
      cycleTab,
      tool,
      color,
      zoom,
      setZoom,
      page,
      goTo,
      gotoSignal,
      view,
      layout,
      readMode,
      measureScale,
      overlayImg,
      compareReport,
      fullscreen,
      toggleFullScreen,
      panel,
      selectedPages,
      search,
      runSearch,
      stepSearch,
      signature,
      stamp,
      ocrLang,
      ocrQuality,
      ocrCleanup,
      recoveryItems,
      restoreRecovery,
      dismissRecovery,
      effectiveBusy,
      toast,
      notify,
      progress,
      scanned,
      ocrProgress,
      ocrDocId,
      ocrLabel,
      cancelOcr,
      dialog,
      ask,
      askForm,
      openFile,
      openData,
      adoptFile,
      openDropped,
      save,
      mergeFiles,
      newFromImages,
      insertImages,
      printDoc,
      executePrint,
      refresh,
      rerender,
      undo,
      redo,
      mutate,
      task,
      runOcr,
      fitWidth,
      setColor,
      setCompareReport,
      setFileMenuSection,
      setHomeOpen,
      setMeasureScale,
      setOverlayImg,
      setPage,
      setPanel,
      setPrintOpen,
      setSelectedPages,
      setStamp,
      setTool,
      setView,
      viewportWidth,
    ],
  );

  return <C.Provider value={value}>{children}</C.Provider>;
}
