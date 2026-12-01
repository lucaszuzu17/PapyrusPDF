import { cpSync, existsSync, rmSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { app, session } from "electron";
import { registerEngineChannel, startEngine, stopEngine } from "./engine-thread.ts";
import { registerFileChannels } from "./file-channels.ts";
import { registerConvertChannel } from "./html-to-pdf.ts";
import { state, testHook } from "./main-state.ts";
import { cleanPrintLeftovers, registerPrintChannel } from "./print.ts";
import { registerRecentChannels } from "./recents.ts";
import { recentFiles } from "./recents-store.ts";
import { cleanExit, registerRecoveryChannels } from "./recovery-channels.ts";
import { registerSystemChannels } from "./system-channels.ts";
import { createWindow, registerWindowChannels } from "./window.ts";

// The start-up order is in this file only: the files above start nothing when they are loaded, so the profile
// folder is set before the instance lock, and the lock is taken before the engine thread starts.
if (__E2E_BUILD__ && testHook) app.setPath("userData", testHook.userData);
else {
  // The program used to be called "Papiro PDF": the first time it opens under the new name, it brings the old profile
  // (recent files, saved signature, preferences). It must come before the instance lock, which makes the folder.
  const now = app.getPath("userData"),
    old = join(app.getPath("appData"), "Papiro PDF");
  try {
    if (!existsSync(now) && existsSync(old)) {
      cpSync(old, now, {
        recursive: true,
        filter: (src) => !/[\\/](lockfile|SingletonLock|SingletonCookie|SingletonSocket)$/.test(src),
      });
    }
  } catch (e) {
    console.error("[profile]", e);
  }
}

const pdfArg = (argv: string[], cwd = process.cwd()): string | null => {
  const a = argv.slice(1).find((x) => !x.startsWith("--") && extname(x).toLowerCase() === ".pdf");
  return a ? resolve(cwd, a) : null;
};

state.pendingPath = pdfArg(process.argv);

// A single window: opening another PDF from Explorer reuses the PapyrusPDF that is already open.
const first = app.requestSingleInstanceLock();
if (!first) app.quit();
app.on("second-instance", (_e, argv, cwd) => {
  const p = pdfArg(argv, cwd);
  if (!state.win) {
    // still starting (or with no window): the file is kept until the interface asks for it
    if (p) state.pendingPath = p;
    if (app.isReady()) createWindow();
    return;
  }
  if (state.win.isMinimized()) state.win.restore();
  state.win.show();
  state.win.focus();
  if (!p) return;
  if (state.rendererReady) state.win.webContents.send("open-path", p);
  else state.pendingPath = p; // the interface is still loading: it asks for the file once ready
});

startEngine(first);
// each test run starts with no recent files (or the file would reopen at the page of the run before)
if (__E2E_BUILD__ && testHook && first)
  for (const file of recentFiles(testHook.userData)) rmSync(file, { force: true });

// ---------- IPC ----------
registerEngineChannel();
registerFileChannels();
registerWindowChannels();
registerRecentChannels();
registerConvertChannel();
registerRecoveryChannels();
registerSystemChannels();
registerPrintChannel();

if (first) {
  app.whenReady().then(() => {
    // No spell checker: with it, Electron would download a dictionary from the internet when
    // Windows has no checker for the language. This way the program makes no connection at all.
    session.defaultSession.setSpellCheckerEnabled(false);
    session.defaultSession.setSpellCheckerLanguages([]);
    createWindow();
    cleanPrintLeftovers();
  });
  app.on("window-all-closed", () => {
    // Clean exit: remove only this session's recovery drafts; an earlier session's unrestored drafts stay (R1).
    cleanExit();
    stopEngine();
    app.quit();
  });
}
