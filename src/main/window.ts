import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from "electron";
import { callEngine } from "./engine-thread.ts";
import { valid } from "./file-call-check.ts";
import { checkPath } from "./ipc-args.ts";
import { mt, state, testHook } from "./main-state.ts";

const here = dirname(fileURLToPath(import.meta.url));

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
  state.win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  // Dropping a file on the window must not replace the interface with the file.
  state.win.webContents.on("will-navigate", (e, url) => {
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
  ipcMain.on("state", (_e, s: { dirty: boolean; title: string; doc: number }) => {
    state.dirty = s.dirty;
    state.activeDoc = s.doc;
    state.win?.setTitle(s.title);
  });

  ipcMain.handle("set-fullscreen", (_e, on: boolean) => {
    state.win?.setFullScreen(!!on);
    return state.win?.isFullScreen() ?? false;
  });
  ipcMain.handle("win-minimize", () => {
    state.win?.minimize();
  });
  ipcMain.handle("win-maximize", () => {
    if (!state.win) return false;
    if (state.win.isMaximized()) state.win.unmaximize();
    else state.win.maximize();
    return state.win.isMaximized();
  });
  ipcMain.handle("win-close", () => {
    state.win?.close();
  });
  ipcMain.handle("win-is-maximized", () => state.win?.isMaximized() ?? false);

  // The interface calls this right after it starts listening to "open-path".
  ipcMain.handle("take-pending-path", () => {
    state.rendererReady = true;
    const p = state.pendingPath;
    state.pendingPath = null;
    return p;
  });

  ipcMain.handle("show-in-folder", (_e, path: unknown) => {
    shell.showItemInFolder(valid(checkPath(path)));
  });
  ipcMain.handle("open-external", (_e, url: string) => {
    if (/^(https?:\/\/|mailto:)/i.test(url)) return shell.openExternal(url);
    return false;
  });
}
