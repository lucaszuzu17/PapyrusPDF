import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from "electron";
import { callEngine } from "./engine-thread.ts";
import { valid } from "./file-call-check.ts";
import { checkExternalUrl, checkPath } from "./ipc-args.ts";
import { mt, state, testHook } from "./main-state.ts";
import { pathAuth } from "./path-auth.ts";
import { isTrustedMainSender } from "./window-policy.ts";

const here = dirname(fileURLToPath(import.meta.url));

/** Validates that an IPC call originates from the main window's top-level frame (H4). */
export function isFromMainWindow(e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean {
  const win = state.win;
  if (!win || win.isDestroyed()) return false;
  const frame = e.senderFrame;
  return isTrustedMainSender({
    senderId: e.sender?.id,
    mainWebContentsId: win.webContents.id,
    isMainFrame: !!frame && frame === win.webContents.mainFrame,
    frameUrl: frame?.url ?? "",
    devRendererUrl: process.env.ELECTRON_RENDERER_URL,
  });
}

// ---------- window ----------
export function createWindow(): void {
  state.win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: "PapyrusPDF",
    titleBarStyle: "hidden",
    backgroundColor: "#1e242b",
    show: false,
    webPreferences: {
      preload: join(here, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true, // needs a CommonJS preload (electron.vite.config.ts, ADR-005)
    },
  });
  Menu.setApplicationMenu(null);
  state.win.once("ready-to-show", () => state.win?.show());
  state.win.on("maximize", () => state.win?.webContents.send("win-maximized", true));
  state.win.on("unmaximize", () => state.win?.webContents.send("win-maximized", false));
  state.win.on("close", (e) => {
    if (!state.dirty || !state.win || (__E2E_BUILD__ && testHook)) return;
    const r = dialog.showMessageBoxSync(state.win, {
      type: "warning",
      buttons: [mt("main.quitBtnLeave"), mt("main.quitBtnCancel")],
      defaultId: 1,
      cancelId: 1,
      message: mt("main.quitMessage"),
      detail: mt("main.quitDetail"),
    });
    if (r === 1) e.preventDefault();
  });
  // full screen: the interface hides its bars; leaving it by Esc or by Windows also reports it
  state.win.on("enter-full-screen", () => state.win?.webContents.send("fullscreen", true));
  state.win.on("leave-full-screen", () => state.win?.webContents.send("fullscreen", false));
  state.win.on("closed", () => {
    state.win = null;
    state.rendererReady = false;
  });
  state.win.webContents.on("did-start-loading", () => {
    state.rendererReady = false;
  });
  state.win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  state.win.webContents.on("will-attach-webview", (e) => e.preventDefault());
  // Dropping a file on the window must not replace the interface with the file.
  state.win.webContents.on("will-navigate", (e, url) => {
    if (url !== state.win?.webContents.getURL()) e.preventDefault();
  });
  state.win.webContents.on("will-redirect", (e, url) => {
    if (url !== state.win?.webContents.getURL()) e.preventDefault();
  });
  if (process.env.ELECTRON_RENDERER_URL) state.win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else state.win.loadFile(join(here, "../renderer/index.html"));

  if (__E2E_BUILD__ && testHook) {
    const hook = testHook;
    state.win.webContents.once("did-finish-load", () => hook.run(state.win!, callEngine, (code) => app.exit(code)));
  }
}

export function registerWindowChannels(): void {
  ipcMain.on("state", (e, s: unknown) => {
    if (!isFromMainWindow(e) || !s || typeof s !== "object") return;
    const obj = s as Record<string, unknown>;
    if (typeof obj.dirty === "boolean") state.dirty = obj.dirty;
    if (typeof obj.doc === "number" && Number.isSafeInteger(obj.doc) && obj.doc >= 0) state.activeDoc = obj.doc;
    if (typeof obj.title === "string") state.win?.setTitle(obj.title.slice(0, 260));
  });

  ipcMain.handle("set-fullscreen", (e, on: unknown) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    state.win?.setFullScreen(!!on);
    return state.win?.isFullScreen() ?? false;
  });
  ipcMain.handle("win-minimize", (e) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    state.win?.minimize();
  });
  ipcMain.handle("win-maximize", (e) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    if (!state.win) return false;
    if (state.win.isMaximized()) state.win.unmaximize();
    else state.win.maximize();
    return state.win.isMaximized();
  });
  ipcMain.handle("win-close", (e) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    state.win?.close();
  });
  ipcMain.handle("win-is-maximized", (e) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    return state.win?.isMaximized() ?? false;
  });

  // The interface calls this right after it starts listening to "open-path".
  ipcMain.handle("take-pending-path", (e) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    state.rendererReady = true;
    const p = state.pendingPath;
    state.pendingPath = null;
    return p;
  });

  ipcMain.handle("show-in-folder", (e, path: unknown) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    const target = valid(checkPath(path));
    if (!pathAuth.canShowInFolder(target)) throw new Error(mt("main.badPath"));
    shell.showItemInFolder(target);
  });
  ipcMain.handle("open-external", (e, url: unknown) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    const safeUrl = checkExternalUrl(url);
    if (safeUrl) return shell.openExternal(safeUrl);
    return false;
  });
}
