import { existsSync } from "node:fs";
import { open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { app, dialog, ipcMain } from "electron";
import type { I18nKey, LangPref } from "../shared/i18n.ts";
import { valid } from "./file-call-check.ts";
import { checkBytes, checkJoin, checkPath } from "./ipc-args.ts";
import { mt, state, testHook } from "./main-state.ts";
import { pathAuth } from "./path-auth.ts";
import { isFromMainWindow } from "./window.ts";

const IMAGE_EXT = ["png", "jpg", "jpeg", "bmp", "gif", "webp"];
const TRANSIENT_FS_CODES = new Set(["EBUSY", "EPERM", "EACCES"]);
const RENAME_DELAYS_MS = [25, 50, 100];
let writeSeq = 0;

const fileData = async (p: string) => {
  const buf = await readFile(p);
  return { path: p, name: basename(p), bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
};

const accessForOpened = (p: string) => (extname(p).toLowerCase() === ".pdf" ? "readwrite" : "read");

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function renameWithRetry(src: string, dst: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(src, dst);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | null)?.code ?? "";
      if (!TRANSIENT_FS_CODES.has(code) || attempt >= RENAME_DELAYS_MS.length) throw err;
      await sleep(RENAME_DELAYS_MS[attempt]);
    }
  }
}

const saveFilter = (kind: string): Electron.FileFilter => {
  const map: Record<string, Electron.FileFilter> = {
    pdf: { name: mt("main.filterPdf"), extensions: ["pdf"] },
    png: { name: mt("main.filterPng"), extensions: ["png"] },
    jpg: { name: mt("main.filterJpg"), extensions: ["jpg"] },
    docx: { name: mt("main.filterDocx"), extensions: ["docx"] },
    txt: { name: mt("main.filterTxt"), extensions: ["txt"] },
    csv: { name: mt("main.filterCsv"), extensions: ["csv"] },
    md: { name: mt("main.filterMd"), extensions: ["md"] },
    any: { name: mt("main.filterAny"), extensions: ["*"] },
  };
  return map[kind] ?? map.pdf;
};
const saveTitle = (kind: string): string => {
  const map: Record<string, I18nKey> = {
    pdf: "main.saveTitlePdf",
    png: "main.saveTitleImg",
    jpg: "main.saveTitleImg",
    docx: "main.saveTitleDocx",
    txt: "main.saveTitleTxt",
    csv: "main.saveTitleCsv",
    md: "main.saveTitleMd",
    any: "main.saveTitleAny",
  };
  return mt(map[kind] ?? "main.saveTitleDefault");
};

export function registerFileChannels(): void {
  ipcMain.handle("get-locale", (e) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    return app.getLocale();
  });
  ipcMain.handle("set-lang", (e, pref: LangPref) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    state.uiLangPref = pref === "pt" || pref === "en" || pref === "es" ? pref : "auto";
  });

  ipcMain.on("allow-dropped-path", (e, dropped: unknown) => {
    if (!isFromMainWindow(e)) return;
    const checked = checkPath(dropped);
    if (checked.ok) pathAuth.allowFile(checked.value, accessForOpened(checked.value));
  });

  ipcMain.handle(
    "open-dialog",
    async (
      e,
      opts: { title?: string; images?: boolean; multi?: boolean; anyFile?: boolean; pfx?: boolean; webDoc?: boolean },
    ) => {
      if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
      if (__E2E_BUILD__ && testHook?.answers.open.length) {
        const picked = testHook.answers.open.shift()!;
        for (const p of picked) pathAuth.allowFile(p, accessForOpened(p));
        return Promise.all(picked.map(fileData));
      }
      const filters = opts?.pfx
        ? [{ name: mt("main.filterPfx"), extensions: ["pfx", "p12"] }]
        : opts?.webDoc
          ? [{ name: mt("main.filterWebDoc"), extensions: ["html", "htm", "md", "markdown"] }]
          : opts?.anyFile
            ? [{ name: mt("main.filterAny"), extensions: ["*"] }]
            : opts?.images
              ? [{ name: mt("main.filterImages"), extensions: IMAGE_EXT }]
              : [{ name: mt("main.filterPdf"), extensions: ["pdf"] }];
      const r = await dialog.showOpenDialog(state.win!, {
        title: typeof opts?.title === "string" ? opts.title : mt("main.openTitle"),
        properties: opts?.multi ? ["openFile", "multiSelections"] : ["openFile"],
        filters,
      });
      if (r.canceled) return [];
      for (const p of r.filePaths) pathAuth.allowFile(p, accessForOpened(p));
      return Promise.all(r.filePaths.map(fileData));
    },
  );

  ipcMain.handle("read-file", (e, path: unknown) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    const target = valid(checkPath(path));
    if (!pathAuth.isAllowed(target, "read")) throw new Error(mt("main.badPath"));
    return fileData(target);
  });

  ipcMain.handle("save-dialog", async (e, suggested: unknown, kind: unknown = "pdf") => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    if (__E2E_BUILD__ && testHook?.answers.save.length) {
      const picked = testHook.answers.save.shift()!;
      if (picked) pathAuth.allowFile(picked, "write");
      return picked;
    }
    const fmt = typeof kind === "string" ? kind : "pdf";
    const r = await dialog.showSaveDialog(state.win!, {
      title: saveTitle(fmt),
      defaultPath: typeof suggested === "string" ? suggested : undefined,
      filters: [saveFilter(fmt)],
    });
    if (r.canceled || !r.filePath) return null;
    pathAuth.allowFile(r.filePath, "write");
    return r.filePath;
  });

  ipcMain.handle("folder-dialog", async (e) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    if (__E2E_BUILD__ && testHook?.answers.folder.length) {
      const picked = testHook.answers.folder.shift()!;
      if (picked) pathAuth.allowDir(picked);
      return picked;
    }
    const r = await dialog.showOpenDialog(state.win!, {
      title: mt("main.folderTitle"),
      properties: ["openDirectory", "createDirectory"],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    pathAuth.allowDir(r.filePaths[0]);
    return r.filePaths[0];
  });

  ipcMain.handle("check-writable", async (e, target: unknown) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    const path = valid(checkPath(target));
    if (!pathAuth.isAllowed(path, "write")) throw new Error(mt("main.badPath"));
    if (existsSync(path)) {
      const fh = await open(path, "r+");
      await fh.close();
      return true;
    }
    const probe = `${path}.papyrus-${process.pid}-${Date.now()}-${++writeSeq}.probe`;
    await writeFile(probe, new Uint8Array());
    await rm(probe, { force: true }).catch(() => {});
    return true;
  });

  ipcMain.handle("write-file", async (e, target: unknown, contents: unknown) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    const path = valid(checkPath(target));
    const bytes = valid(checkBytes(contents));
    if (!pathAuth.isAllowed(path, "write")) throw new Error(mt("main.badPath"));
    // Atomic durable write: unique temp file + fsync + transient Windows lock retry on rename.
    const tmp = `${path}.papyrus-${process.pid}-${Date.now()}-${++writeSeq}.tmp`;
    try {
      const fh = await open(tmp, "wx");
      try {
        await fh.writeFile(bytes);
        await fh.sync();
      } finally {
        await fh.close();
      }
      await renameWithRetry(tmp, path);
      return true;
    } catch (err) {
      await rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
  });

  ipcMain.handle("join-path", (e, ...parts: unknown[]) => {
    if (!isFromMainWindow(e)) throw new Error(mt("main.engineBadArguments"));
    return valid(checkJoin(parts));
  });
}
