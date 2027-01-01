import { readdirSync, rmSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, ipcMain, session } from "electron";
import { valid } from "./file-call-check.ts";
import { checkPath } from "./ipc-args.ts";
import { curLang, mt } from "./main-state.ts";
import { markdownToHtml } from "./markdown.ts";
import { pathAuth } from "./path-auth.ts";
import { isFromMainWindow } from "./window.ts";
import {
  CONVERT_FOLDER_PREFIX,
  createConcurrencyGate,
  isAllowedConvertUrl,
  isConvertFolder,
  MAX_HIDDEN_WINDOWS,
  sanitizeConvertPageSize,
} from "./window-policy.ts";

// --- HTML / Markdown → PDF (100% offline through Electron's embedded Chromium) ---
const convertDirs = new Set<string>();
const allowedConvertRoots = new Map<number, string>();
const convertGate = createConcurrencyGate(MAX_HIDDEN_WINDOWS);
let offlineConvertSession: Electron.Session | null = null;

function getOfflineConvertSession(): Electron.Session {
  if (offlineConvertSession) return offlineConvertSession;
  const offSes = session.fromPartition("papyrus-offline", { cache: false });
  offSes.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  offSes.setPermissionCheckHandler(() => false);
  // Strict allowlist: blocks http/https/ws/wss/ftp/UNC SMB and restricts file:// reads to the active source folder.
  offSes.webRequest.onBeforeRequest((details, cb) => {
    const allowedDir = details.webContentsId !== undefined ? allowedConvertRoots.get(details.webContentsId) : undefined;
    if (allowedDir && isAllowedConvertUrl(details.url, allowedDir)) cb({});
    else cb({ cancel: true });
  });
  offlineConvertSession = offSes;
  return offSes;
}

export function registerConvertChannel(): void {
  ipcMain.handle(
    "convert-to-pdf",
    async (e, opts: { path?: unknown; pageSize?: unknown; landscape?: unknown } | null) => {
      if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
      const srcPath = valid(checkPath(opts?.path));
      if (!pathAuth.isAllowed(srcPath, "read")) throw new Error(mt("main.badPath"));
      const release = convertGate.acquire();
      if (!release) throw new Error(mt("main.engineBadArguments"));
      const ext = extname(srcPath).toLowerCase();
      const baseName = basename(srcPath, ext);
      const dir = await mkdtemp(join(tmpdir(), CONVERT_FOLDER_PREFIX));
      convertDirs.add(dir);
      let bw: BrowserWindow | null = null;
      let wcId: number | null = null;
      try {
        const offSes = getOfflineConvertSession();
        const isMd = ext === ".md" || ext === ".markdown";
        const loadPath = isMd ? join(dir, "doc.html") : srcPath;
        const allowedRoot = isMd ? dir : dirname(srcPath);
        if (isMd) {
          const md = await readFile(srcPath, "utf8");
          await writeFile(loadPath, markdownToHtml(md, baseName, curLang()), "utf8");
        }
        const targetUrl = pathToFileURL(loadPath).href;
        bw = new BrowserWindow({
          show: false,
          webPreferences: {
            session: offSes,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            javascript: false,
          },
        });
        wcId = bw.webContents.id;
        allowedConvertRoots.set(wcId, allowedRoot);
        bw.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
        bw.webContents.on("will-navigate", (ev, url) => {
          if (url !== targetUrl) ev.preventDefault();
        });
        bw.webContents.on("will-redirect", (ev) => ev.preventDefault());
        await bw.loadFile(loadPath);
        const pdfBuf = await bw.webContents.printToPDF({
          pageSize: sanitizeConvertPageSize(opts?.pageSize),
          landscape: !!opts?.landscape,
          printBackground: true,
        });
        return { name: `${baseName}.pdf`, bytes: new Uint8Array(pdfBuf) };
      } finally {
        if (wcId !== null) allowedConvertRoots.delete(wcId);
        if (bw && !bw.isDestroyed()) bw.destroy();
        await rm(dir, { recursive: true, force: true }).catch(() => {});
        convertDirs.delete(dir);
        release();
      }
    },
  );
  app.on("will-quit", () => {
    for (const d of convertDirs) {
      try {
        rmSync(d, { recursive: true, force: true });
      } catch {
        /* left to the clean-up of the next start */
      }
    }
  });
}

/** Removes leftover HTML/Markdown conversion folders if the app crashed before cleanup. */
export function cleanConvertLeftovers(): void {
  try {
    for (const name of readdirSync(tmpdir())) {
      if (!isConvertFolder(name)) continue;
      const p = join(tmpdir(), name);
      if (Date.now() - statSync(p).mtimeMs > 3_600_000) rmSync(p, { recursive: true, force: true });
    }
  } catch {
    /* temporary folder unavailable: nothing to clean */
  }
}
