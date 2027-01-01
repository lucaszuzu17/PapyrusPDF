// Pure window, URL, CSP, concurrency and IPC sender security policies (H1, H4, M2).
// No Electron import, so Node unit tests verify every rule directly.
import { win32 } from "node:path";
import { fileURLToPath } from "node:url";

/** Prefix of temporary folders created for HTML/Markdown to PDF conversion. */
export const CONVERT_FOLDER_PREFIX = "papyrus-html2pdf-";

/** Is `name`, in the temporary folder, a leftover of an HTML/Markdown conversion? */
export const isConvertFolder = (name: string): boolean => name.startsWith(CONVERT_FOLDER_PREFIX);

/** Strict Content-Security-Policy for the hidden print window. */
export const PRINT_CSP =
  "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'";

/** Maximum concurrent hidden BrowserWindows for conversion or printing (H3). */
export const MAX_HIDDEN_WINDOWS = 2;

const normalizeWinPath = (p: string): string => win32.resolve(p).toLowerCase();

/** True when `target` is equal to or strictly inside `root` (Windows path semantics, no `..` escape). */
export function isPathInsideDir(target: string, root: string): boolean {
  const normRoot = normalizeWinPath(root);
  const normTarget = normalizeWinPath(target);
  const rel = win32.relative(normRoot, normTarget);
  return rel === "" || (!rel.startsWith("..") && rel !== ".." && !win32.isAbsolute(rel));
}

/**
 * Extracts a local Windows path from a `file:` URL, rejecting any remote/UNC host (`file://server/share/...`).
 * Returns `null` if the URL is not a local `file:` URL or carries a non-empty hostname.
 */
export function localFileUrlToPath(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "file:") return null;
  // A non-empty hostname on Windows resolves as an SMB/UNC network share (outbound NTLM leak).
  if (parsed.hostname !== "" && parsed.hostname.toLowerCase() !== "localhost") return null;
  // Reject explicit UNC forms encoded into pathname (e.g. file://///server/share or file:///\\server\share).
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  if (decodedPath.includes("\0")) return null;
  if (/^\/{2,}/.test(decodedPath) || decodedPath.includes("\\")) {
    // Allow standard /C:/... or /C:\... only after checking for UNC prefix
    if (/^\/[\\/]{2}/.test(decodedPath) || /^\/{2,}/.test(decodedPath)) return null;
  }
  try {
    // On non-Windows or Windows, derive a normalized Windows path when pathname starts with /X:/
    const driveMatch = /^\/([A-Za-z]:\/.*)$/.exec(decodedPath);
    if (driveMatch) return win32.resolve(driveMatch[1]);
    return fileURLToPath(parsed);
  } catch {
    return null;
  }
}

/**
 * Strict allowlist for requests made inside the HTML/Markdown -> PDF conversion window (H1).
 * Blocks all network protocols (`http`, `https`, `ws`, `wss`, `ftp`, `mailto`, etc.), blocks all
 * UNC/SMB `file://host/...` paths, and restricts local `file:` reads strictly to `allowedDir`.
 */
export function isAllowedConvertUrl(rawUrl: string, allowedDir: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol === "data:" || parsed.protocol === "blob:") return true;
  if (parsed.protocol !== "file:") return false;
  const localPath = localFileUrlToPath(rawUrl);
  if (!localPath) return false;
  return isPathInsideDir(localPath, allowedDir);
}

/**
 * Strict allowlist for requests in the main/default session (M2).
 * In production (`!devRendererUrl`), blocks all network schemes (`http`, `https`, `ws`, `wss`, `ftp`)
 * and all UNC `file://` URLs while allowing local app assets, `data:`, `blob:`, and `devtools:`.
 * In dev mode (`devRendererUrl`), additionally allows the Vite dev server origin and localhost HMR sockets.
 */
export function isAllowedSessionUrl(rawUrl: string, devRendererUrl?: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  const proto = parsed.protocol;
  if (proto === "data:" || proto === "blob:" || proto === "devtools:" || proto === "chrome-extension:") return true;
  if (proto === "file:") return localFileUrlToPath(rawUrl) !== null;
  if (devRendererUrl) {
    try {
      const dev = new URL(devRendererUrl);
      if (parsed.origin === dev.origin) return true;
      if ((proto === "ws:" || proto === "wss:") && parsed.hostname === dev.hostname) return true;
    } catch {
      /* invalid dev URL: fall through to deny */
    }
  }
  return false;
}

/** Sanitizes `pageSize` for `convert-to-pdf`: only `"A4"` and `"Letter"` are accepted. */
export function sanitizeConvertPageSize(value: unknown): "A4" | "Letter" {
  return value === "Letter" ? "Letter" : "A4";
}

/** Injects the strict print CSP meta tag into generated print HTML without altering `buildPrintHtml` output. */
export function injectPrintCsp(html: string): string {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${PRINT_CSP}">`;
  const marker = '<meta charset="utf-8">';
  if (html.includes("Content-Security-Policy")) return html;
  if (html.includes(marker)) return html.replace(marker, `${marker}${tag}`);
  return html.replace("<head>", `<head>${tag}`);
}

/** Validates that an IPC event came from the main window's top-level frame (H4). */
export function isTrustedMainSender(info: {
  senderId: number | undefined;
  mainWebContentsId: number | undefined;
  isMainFrame: boolean;
  frameUrl: string;
  devRendererUrl?: string;
}): boolean {
  if (info.mainWebContentsId === undefined || info.senderId !== info.mainWebContentsId) return false;
  if (!info.isMainFrame) return false;
  if (!info.frameUrl) return false;
  if (info.devRendererUrl) {
    try {
      return new URL(info.frameUrl).origin === new URL(info.devRendererUrl).origin;
    } catch {
      return false;
    }
  }
  return localFileUrlToPath(info.frameUrl) !== null;
}

/**
 * Simple non-blocking concurrency gate for hidden BrowserWindows (conversion, printing).
 * Returns a release callback if a slot is available, or `null` when `max` jobs are already active.
 */
export function createConcurrencyGate(max = MAX_HIDDEN_WINDOWS): {
  acquire: () => (() => void) | null;
  active: () => number;
} {
  let count = 0;
  return {
    acquire() {
      if (count >= max) return null;
      count++;
      let released = false;
      return () => {
        if (!released) {
          released = true;
          count = Math.max(0, count - 1);
        }
      };
    },
    active: () => count,
  };
}
