import { existsSync } from "node:fs";
import { open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { app, dialog, ipcMain } from "electron";
import type { I18nKey, LangPref } from "../shared/i18n.ts";
import { valid } from "./file-call-check.ts";
import { checkBytes, checkJoin, checkPath } from "./ipc-args.ts";
import { mt, state, testHook } from "./main-state.ts";

const IMAGE_EXT = ["png", "jpg", "jpeg", "bmp", "gif", "webp"];
const fileData = async (p: string) => ({ path: p, name: basename(p), bytes: new Uint8Array(await readFile(p)) });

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
  ipcMain.handle("get-locale", () => app.getLocale());
  ipcMain.handle("set-lang", (_e, pref: LangPref) => {
    state.uiLangPref = pref === "pt" || pref === "en" || pref === "es" ? pref : "auto";
  });

  ipcMain.handle(
    "open-dialog",
    async (
      _e,
      opts: { title?: string; images?: boolean; multi?: boolean; anyFile?: boolean; pfx?: boolean; webDoc?: boolean },
    ) => {
      if (__E2E_BUILD__ && testHook?.answers.open.length)
        return Promise.all(testHook.answers.open.shift()!.map(fileData));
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
        title: opts?.title ?? mt("main.openTitle"),
        properties: opts?.multi ? ["openFile", "multiSelections"] : ["openFile"],
        filters,
      });
      if (r.canceled) return [];
      return Promise.all(r.filePaths.map(fileData));
    },
  );

  ipcMain.handle("read-file", (_e, path: unknown) => fileData(valid(checkPath(path))));

  ipcMain.handle("save-dialog", async (_e, suggested: string, kind = "pdf") => {
    if (__E2E_BUILD__ && testHook?.answers.save.length) return testHook.answers.save.shift()!;
    const r = await dialog.showSaveDialog(state.win!, {
      title: saveTitle(kind),
      defaultPath: suggested,
      filters: [saveFilter(kind)],
    });
    return r.canceled ? null : r.filePath;
  });

  ipcMain.handle("folder-dialog", async () => {
    if (__E2E_BUILD__ && testHook?.answers.folder.length) return testHook.answers.folder.shift()!;
    const r = await dialog.showOpenDialog(state.win!, {
      title: mt("main.folderTitle"),
      properties: ["openDirectory", "createDirectory"],
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle("check-writable", async (_e, target: unknown) => {
    const path = valid(checkPath(target));
    if (existsSync(path)) {
      const fh = await open(path, "r+");
      await fh.close();
      return true;
    }
    const probe = `${path}.papyrus-${process.pid}-${Date.now()}.probe`;
    await writeFile(probe, new Uint8Array());
    await rm(probe, { force: true }).catch(() => {});
    return true;
  });

  ipcMain.handle("write-file", async (_e, target: unknown, contents: unknown) => {
    const path = valid(checkPath(target));
    const bytes = valid(checkBytes(contents));
    // Atomic write through a temporary file in the same folder, so that a failure never corrupts the PDF
    const tmp = `${path}.papyrus-${process.pid}-${Date.now()}.tmp`;
    try {
      await writeFile(tmp, bytes);
      await rename(tmp, path);
      return true;
    } catch (err) {
      await rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
  });

  ipcMain.handle("join-path", (_e, ...parts: unknown[]) => valid(checkJoin(parts)));
}
