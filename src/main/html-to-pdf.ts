import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { BrowserWindow, ipcMain, session } from "electron";
import { valid } from "./file-call-check.ts";
import { checkPath } from "./ipc-args.ts";
import { curLang } from "./main-state.ts";
import { markdownToHtml } from "./markdown.ts";

// --- HTML / Markdown → PDF (100% offline through Electron's embedded Chromium) ---
export function registerConvertChannel(): void {
  ipcMain.handle(
    "convert-to-pdf",
    async (_e, opts: { path: string; pageSize?: "A4" | "Letter"; landscape?: boolean }) => {
      const srcPath = valid(checkPath(opts?.path));
      const ext = extname(srcPath).toLowerCase();
      const baseName = basename(srcPath, ext);
      const dir = await mkdtemp(join(tmpdir(), "papyrus-html2pdf-"));
      let bw: BrowserWindow | null = null;
      try {
        const offSes = session.fromPartition(`papyrus-offline-${Date.now()}`, { cache: false });
        // Blocks absolutely every external request (http/https/ws) to stay 100% offline
        offSes.webRequest.onBeforeRequest((details, cb) => {
          if (/^(https?|wss?):/i.test(details.url)) cb({ cancel: true });
          else cb({});
        });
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
        if (ext === ".md" || ext === ".markdown") {
          const md = await readFile(srcPath, "utf8");
          const htmlPath = join(dir, "doc.html");
          await writeFile(htmlPath, markdownToHtml(md, baseName, curLang()), "utf8");
          await bw.loadFile(htmlPath);
        } else {
          await bw.loadFile(srcPath);
        }
        const pdfBuf = await bw.webContents.printToPDF({
          pageSize: opts.pageSize ?? "A4",
          landscape: !!opts.landscape,
          printBackground: true,
        });
        return { name: `${baseName}.pdf`, bytes: new Uint8Array(pdfBuf) };
      } finally {
        if (bw && !bw.isDestroyed()) bw.destroy();
        await rm(dir, { recursive: true, force: true }).catch(() => {});
      }
    },
  );
}
