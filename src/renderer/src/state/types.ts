import type { I18nKey, LangPref, UiLang } from "../../../shared/i18n.ts";
import type { PrintJobOptions } from "../../../shared/print-types.ts";
import type { CompareReport, DocInfo, SearchHit } from "../api.ts";
import type {
  FileSection,
  FormField,
  FormValues,
  InFile,
  Layout,
  OpenDoc,
  OverlayImage,
  Panel,
  ReadMode,
  RGB,
  Stamp,
  TabItem,
  ThemePref,
  Tool,
  View,
} from "../state.tsx";

export interface SearchState {
  query: string;
  hits: SearchHit[];
  active: number;
}

/** What each tab remembers while another one is in front. */
export interface TabSnap {
  doc: OpenDoc;
  page: number;
  zoom: number;
  search: SearchState;
  scanned: number[];
  selectedPages: number[];
  view: View;
}

export interface Dialog {
  kind: "prompt" | "password" | "signature" | "confirm" | "form";
  title: string;
  message?: string;
  value?: string;
  multiline?: boolean;
  okLabel?: string;
  fields?: FormField[];
  validate?: (v: FormValues) => string | null;
  resolve: (v: string | null) => void;
}

export interface Ctx {
  uiLangPref: LangPref;
  lang: UiLang;
  systemLang: UiLang;
  setUiLang: (p: LangPref) => void;
  t: (key: I18nKey, vars?: Record<string, string | number>) => string;
  theme: ThemePref;
  resolvedTheme: "light" | "dark";
  setTheme: (th: ThemePref) => void;
  toggleTheme: () => void;
  fileMenuOpen: boolean;
  fileMenuSection: FileSection;
  setFileMenuSection: (s: FileSection) => void;
  setFileMenuOpen: (on: boolean, section?: FileSection) => void;
  printOpen: boolean;
  setPrintOpen: (on: boolean) => void;
  homeOpen: boolean;
  setHomeOpen: (on: boolean) => void;
  doc: OpenDoc | null;
  tabs: TabItem[];
  switchTab: (id: number) => void;
  closeTab: (id: number) => Promise<void>;
  cycleTab: (d: number) => void;
  tool: Tool;
  setTool: (t: Tool) => void;
  color: RGB;
  setColor: (c: RGB) => void;
  zoom: number;
  setZoom: (z: number | ((z: number) => number)) => void;
  page: number;
  setPage: (p: number) => void;
  goTo: (p: number) => void;
  gotoSignal: { page: number; n: number };
  view: View;
  setView: (v: View) => void;
  layout: Layout;
  setLayout: (l: Layout) => void;
  readMode: ReadMode;
  setReadMode: (m: ReadMode) => void;
  measureScale: number;
  setMeasureScale: (s: number) => void;
  overlayImg: OverlayImage | null;
  setOverlayImg: (img: OverlayImage | null) => void;
  compareReport: CompareReport | null;
  setCompareReport: (r: CompareReport | null) => void;
  fullscreen: boolean;
  toggleFullScreen: (on?: boolean) => void;
  panel: Panel;
  setPanel: (p: Panel) => void;
  selectedPages: number[];
  setSelectedPages: (p: number[]) => void;
  search: SearchState;
  runSearch: (q: string) => Promise<void>;
  stepSearch: (d: number) => void;
  signature: string | null;
  setSignature: (s: string | null) => void;
  stamp: Stamp | null;
  setStamp: (s: Stamp | null) => void;
  ocrLang: string;
  setOcrLang: (l: string) => void;
  ocrQuality: "neural" | "best" | "fast";
  setOcrQuality: (q: "neural" | "best" | "fast") => void;
  ocrCleanup: boolean;
  setOcrCleanup: (on: boolean) => void;
  recoveryItems: { id: string; name: string; origPath: string | null; savedAt: number }[];
  restoreRecovery: () => Promise<void>;
  dismissRecovery: () => Promise<void>;
  busy: string | null;
  toast: string | null;
  notify: (m: string) => void;
  progress: { done: number; total: number } | null;
  scanned: number[];
  ocrProgress: { done: number; total: number } | null;
  dialog: Dialog | null;
  closeDialog: (v: string | null) => void;
  ask: (d: Omit<Dialog, "resolve">) => Promise<string | null>;
  askForm: (d: {
    title: string;
    message?: string;
    okLabel?: string;
    fields: FormField[];
    validate?: (v: FormValues) => string | null;
  }) => Promise<FormValues | null>;
  // actions
  openFile: (path?: string) => Promise<void>;
  openData: (f: InFile) => Promise<void>;
  /** Starts working on a file the app has just written (e.g. a protected copy), in the same tab. */
  adoptFile: (path: string, bytes: Uint8Array, password?: string) => Promise<void>;
  openDropped: (files: File[]) => Promise<void>;
  save: (as?: boolean) => Promise<void>;
  mergeFiles: (files?: InFile[]) => Promise<void>;
  newFromImages: (files?: InFile[]) => Promise<void>;
  insertImages: (files?: InFile[]) => Promise<void>;
  printDoc: () => Promise<void>;
  executePrint: (opts: PrintJobOptions) => Promise<{ ok: boolean; reason?: string; pages: number } | undefined>;
  refresh: () => Promise<void>;
  rerender: () => void;
  undo: () => Promise<unknown>;
  redo: () => Promise<unknown>;
  /** Runs a change on the document. Returns whether it worked (on an error, the notice was already shown). */
  mutate: (label: string, fn: () => Promise<DocInfo | { info: DocInfo }>) => Promise<boolean>;
  task: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>;
  /** "scanned" = the pages without text, checked at that moment (the list on screen may be out of date). */
  runOcr: (pages: number[] | "scanned") => Promise<void>;
  fitWidth: () => void;
  viewportWidth: React.MutableRefObject<number>;
}
