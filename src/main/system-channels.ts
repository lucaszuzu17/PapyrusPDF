import { ipcMain, shell } from "electron";
import type { PrinterInfo } from "../shared/print-types.ts";
import { state, testHook } from "./main-state.ts";

// --- system utilities for the UI (printers, default apps, e2e mode) ---
export function registerSystemChannels(): void {
  ipcMain.handle("is-e2e", () => __E2E_BUILD__ && !!testHook?.answers.printTo);
  ipcMain.handle("open-default-apps", async () => {
    if (process.platform === "win32") await shell.openExternal("ms-settings:defaultapps").catch(() => {});
  });
  ipcMain.handle("get-printers", async (): Promise<PrinterInfo[]> => {
    try {
      const wc = state.win?.webContents;
      if (!wc) return [];
      const list = await wc.getPrintersAsync();
      return list.map((p) => ({
        name: p.name,
        displayName: p.displayName || p.name,
        isDefault: Boolean((p as { isDefault?: boolean }).isDefault),
        description: p.description || undefined,
      }));
    } catch {
      return [];
    }
  });
}
