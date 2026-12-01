import { basename } from "node:path";
import { app, ipcMain } from "electron";
import { valid } from "./file-call-check.ts";
import { checkPath } from "./ipc-args.ts";
import { testHook } from "./main-state.ts";
import { clearRecents, type Recent, readRecents, removeRecent, samePath, saveRecents } from "./recents-store.ts";

const profileDir = () => app.getPath("userData");
let recents: Recent[] | null = null;
const loadRecents = (): Recent[] => {
  recents ??= readRecents(profileDir());
  return recents;
};

// --- recent files ---
// Does not check that the files exist: a network path that is down would freeze the app's start
// for several seconds, and an unplugged USB stick would lose the remembered page.
// A file that is gone is handled when the user clicks it.
export function registerRecentChannels(): void {
  ipcMain.handle("recent-list", () => loadRecents());
  ipcMain.handle("recent-add", (_e, opened: unknown) => {
    const path = valid(checkPath(opened));
    const list = loadRecents();
    const old = list.find((r) => samePath(r.path, path));
    recents = [
      { path, name: basename(path), page: old?.page ?? 0, when: Date.now() },
      ...list.filter((r) => r !== old),
    ].slice(0, 12);
    saveRecents(profileDir(), recents);
    if (!(__E2E_BUILD__ && testHook)) app.addRecentDocument(path);
    return recents[0].page;
  });
  ipcMain.on("recent-page", (_e, target: unknown, page: number) => {
    const path = checkPath(target);
    if (!path.ok) return; // a message with no reply: nobody to tell, and nothing to remember
    const list = loadRecents();
    const r = list.find((x) => samePath(x.path, path.value));
    if (r && r.page !== page && Number.isInteger(page) && page >= 0) {
      r.page = page;
      saveRecents(profileDir(), list);
    }
  });
  ipcMain.handle("recent-remove", (_e, target: unknown) => {
    const path = valid(checkPath(target));
    recents = removeRecent(profileDir(), loadRecents(), path);
    return recents;
  });
  ipcMain.handle("recent-clear", () => {
    recents = clearRecents(profileDir());
    if (!(__E2E_BUILD__ && testHook)) app.clearRecentDocuments();
    return recents;
  });
}
