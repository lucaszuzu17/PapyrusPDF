import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { EngineActionArgs, EngineActionResult, RendererActionName } from "../shared/engine-actions.ts";
import type { PrinterInfo, PrintJobOptions } from "../shared/print-types.ts";

export interface FileData {
  path: string;
  name: string;
  bytes: Uint8Array;
}
export interface Recent {
  path: string;
  name: string;
  page: number;
  when: number;
}
export interface Progress {
  label: string;
  done: number;
  total: number;
}
export interface RecoveryMeta {
  id: string;
  name: string;
  origPath: string | null;
  savedAt: number;
  /** True for a draft saved by version 1.0.2 (`tab_<n>` id). */
  isLegacy: boolean;
}
export interface RecoveryWriteDraftRequest {
  docId: number;
  id: string;
  name: string;
  origPath: string | null;
}
export type RecoveryWriteDraftResult = { status: "saved" | "too-large" | "failed"; bytes?: number };
export interface RecoveryAdoptRequest {
  oldId: string;
  newId: string;
  name: string;
  origPath: string | null;
}
export interface EngineCallMeta {
  priority?: "urgent" | "interactive" | "normal" | "background";
  cancelKey?: string;
}
export type { PrinterInfo, PrintJobOptions };

const on = <T>(channel: string, cb: (v: T) => void) => {
  const h = (_: unknown, v: T) => cb(v);
  ipcRenderer.on(channel, h);
  return () => {
    ipcRenderer.removeListener(channel, h);
  };
};

const api = {
  /** Call to the engine of the document `doc` (each tab has its own). */
  engine: <N extends RendererActionName>(
    doc: number,
    method: N,
    ...args: EngineActionArgs<N>
  ): Promise<EngineActionResult<N>> => ipcRenderer.invoke("engine", doc, method, args),
  /** Call to the engine with optional scheduler metadata (priority / cancelKey). */
  engineWithMeta: <N extends RendererActionName>(
    doc: number,
    method: N,
    args: EngineActionArgs<N>,
    meta?: EngineCallMeta,
  ): Promise<EngineActionResult<N>> => ipcRenderer.invoke("engine", doc, method, args, meta),
  /** Cancels any queued or in-flight engine call tagged with `cancelKey`. */
  cancelEngineKey: (cancelKey: string): Promise<void> => ipcRenderer.invoke("engine-cancel-key", cancelKey),
  openDialog: (opts?: {
    title?: string;
    images?: boolean;
    multi?: boolean;
    anyFile?: boolean;
    pfx?: boolean;
    webDoc?: boolean;
  }): Promise<FileData[]> => ipcRenderer.invoke("open-dialog", opts ?? {}),
  readFile: (path: string): Promise<FileData> => ipcRenderer.invoke("read-file", path),
  saveDialog: (
    suggested: string,
    kind: "pdf" | "png" | "jpg" | "docx" | "txt" | "csv" | "md" | "any" = "pdf",
  ): Promise<string | null> => ipcRenderer.invoke("save-dialog", suggested, kind),
  folderDialog: (): Promise<string | null> => ipcRenderer.invoke("folder-dialog"),
  writeFile: (path: string, bytes: Uint8Array): Promise<boolean> => ipcRenderer.invoke("write-file", path, bytes),
  checkWritable: (path: string): Promise<boolean> => ipcRenderer.invoke("check-writable", path),
  joinPath: (...parts: string[]): Promise<string> => ipcRenderer.invoke("join-path", ...parts),
  showInFolder: (path: string): Promise<void> => ipcRenderer.invoke("show-in-folder", path),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke("open-external", url),
  convertToPdf: (opts: {
    path: string;
    pageSize?: "A4" | "Letter";
    landscape?: boolean;
  }): Promise<{ name: string; bytes: Uint8Array }> => ipcRenderer.invoke("convert-to-pdf", opts),
  recoveryList: (): Promise<RecoveryMeta[]> => ipcRenderer.invoke("recovery-list"),
  recoverySave: (entry: { id: string; name: string; origPath: string | null; bytes: Uint8Array }): Promise<boolean> =>
    ipcRenderer.invoke("recovery-save", entry),
  recoveryWriteDraft: (req: RecoveryWriteDraftRequest): Promise<RecoveryWriteDraftResult> =>
    ipcRenderer.invoke("recovery-write-draft", req),
  recoveryAdopt: (req: RecoveryAdoptRequest): Promise<boolean> => ipcRenderer.invoke("recovery-adopt", req),
  recoveryLoad: (id: string): Promise<{ name: string; origPath: string | null; bytes: Uint8Array } | null> =>
    ipcRenderer.invoke("recovery-load", id),
  recoveryDelete: (id: string): Promise<boolean> => ipcRenderer.invoke("recovery-delete", id),
  /** Removes only the given drafts (the ones offered at start-up); every other draft is kept. */
  recoveryClear: (ids: string[]): Promise<boolean> => ipcRenderer.invoke("recovery-clear", ids),
  setState: (s: { dirty: boolean; title: string; doc: number }) => ipcRenderer.send("state", s),
  setFullScreen: (on: boolean): Promise<boolean> => ipcRenderer.invoke("set-fullscreen", on),
  onFullScreen: (cb: (on: boolean) => void) => on("fullscreen", cb),
  winMinimize: (): Promise<void> => ipcRenderer.invoke("win-minimize"),
  winMaximize: (): Promise<boolean> => ipcRenderer.invoke("win-maximize"),
  winClose: (): Promise<void> => ipcRenderer.invoke("win-close"),
  winIsMaximized: (): Promise<boolean> => ipcRenderer.invoke("win-is-maximized"),
  onWinMaximized: (cb: (max: boolean) => void) => on("win-maximized", cb),
  takePendingPath: (): Promise<string | null> => ipcRenderer.invoke("take-pending-path"),
  /** Path on disk of a file dragged to the window ("" if it does not come from the disk). */
  pathForFile: (file: File): string => {
    try {
      const p = webUtils.getPathForFile(file);
      // Only Chromium's native OS File objects return a non-empty path here; notify main privately.
      if (p) ipcRenderer.send("allow-dropped-path", p);
      return p;
    } catch {
      return "";
    }
  },
  print: (
    doc: number,
    optsOrPages?: number[] | PrintJobOptions,
  ): Promise<{ ok: boolean; reason?: string; pages: number }> => ipcRenderer.invoke("print", doc, optsOrPages),
  getPrinters: (): Promise<PrinterInfo[]> => ipcRenderer.invoke("get-printers"),
  openDefaultApps: (): Promise<void> => ipcRenderer.invoke("open-default-apps"),
  isE2e: (): Promise<boolean> => ipcRenderer.invoke("is-e2e"),
  recentList: (): Promise<Recent[]> => ipcRenderer.invoke("recent-list"),
  /** Registers the file as recent and returns the page it was at the last time. */
  recentAdd: (path: string): Promise<number> => ipcRenderer.invoke("recent-add", path),
  recentPage: (path: string, page: number) => ipcRenderer.send("recent-page", path, page),
  recentRemove: (path: string): Promise<Recent[]> => ipcRenderer.invoke("recent-remove", path),
  recentClear: (): Promise<Recent[]> => ipcRenderer.invoke("recent-clear"),
  onOcrProgress: (cb: (p: { page: number; done: number; total: number }) => void) => on("ocr-progress", cb),
  onProgress: (cb: (p: Progress) => void) => on("progress", cb),
  /** Another PDF opened from Explorer while PapyrusPDF was already open. */
  onOpenPath: (cb: (path: string) => void) => on("open-path", cb),
  getSystemLocale: (): Promise<string> => ipcRenderer.invoke("get-locale"),
  setUiLang: (pref: "auto" | "pt" | "en" | "es"): Promise<void> => ipcRenderer.invoke("set-lang", pref),
};

contextBridge.exposeInMainWorld("papyrus", api);
export type PapyrusApi = typeof api;
