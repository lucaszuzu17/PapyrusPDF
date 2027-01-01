// Checks on the arguments of the file calls (R5, FR6.5): the shape of each value, not which file it names.
// Opening from recent files, drag and drop and Explorer all send paths the person never picked in a dialog,
// so the calls are not limited to picked files (see docs/ARCHITECTURE.md).
// Pure: no Electron and no disk access. The main process turns a problem into a translated message.
import { win32 } from "node:path";
import { isAbsoluteFilePath } from "../shared/engine-actions.ts";

export type FileCallProblem = "badPath" | "badBytes" | "outsideFolder";
export type Checked<T> = { ok: true; value: T } | { ok: false; problem: FileCallProblem };

const accepted = <T>(value: T): Checked<T> => ({ ok: true, value });
const refused = (problem: FileCallProblem): Checked<never> => ({ ok: false, problem });

/** Reserved Windows device names (bare or with any extension) that must never appear as a path segment. */
const RESERVED_WIN_DEVICE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;

/** Rejects control characters and ASCII DEL in external URLs. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters must be rejected in URLs.
const URL_CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function hasReservedDeviceSegment(path: string): boolean {
  // Strip drive prefix (C:\) or long/UNC prefix (\\?\C:\, \\?\UNC\server\share, \\server\share) before checking segments.
  let tail = path;
  if (/^\\\\\?\\UNC\\/i.test(tail)) tail = tail.slice(8);
  else if (/^\\\\\?\\[A-Za-z]:\\/i.test(tail)) tail = tail.slice(7);
  else if (/^[A-Za-z]:[\\/]/.test(tail)) tail = tail.slice(3);
  else if (/^[\\/]{2}/.test(tail)) tail = tail.replace(/^[\\/]{2}[^\\/]+[\\/]+[^\\/]+[\\/]?/, "");
  const segments = tail.split(/[\\/]+/).filter(Boolean);
  return segments.some((seg) => RESERVED_WIN_DEVICE.test(seg.trim()));
}

/** A full path on a drive or a network share: not empty, not relative, no NUL, not a device (`\\.\` or `CON`/`NUL`). */
export function checkPath(value: unknown): Checked<string> {
  if (!isAbsoluteFilePath(value) || hasReservedDeviceSegment(value)) return refused("badPath");
  return accepted(value);
}

/** Validates an external URL before handing it to `shell.openExternal`: only `http:`, `https:` and `mailto:`. */
export function checkExternalUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value || URL_CONTROL_CHARS.test(value)) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 4096) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol === "mailto:") return parsed.pathname ? trimmed : null;
  if ((parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.hostname) return trimmed;
  return null;
}

/** The contents of a file to write. */
export function checkBytes(value: unknown): Checked<Uint8Array> {
  return value instanceof Uint8Array ? accepted(value) : refused("badBytes");
}

/** Joins a folder and the parts under it; the result may not leave the folder. */
export function checkJoin(parts: readonly unknown[]): Checked<string> {
  const [folder, ...rest] = parts;
  const root = checkPath(folder);
  if (!root.ok) return root;
  const names: string[] = [];
  for (const part of rest) {
    if (typeof part !== "string" || part.includes("\0")) return refused("badPath");
    if (win32.isAbsolute(part) || /^[A-Za-z]:/.test(part)) return refused("outsideFolder");
    names.push(part);
  }
  const joined = win32.join(root.value, ...names);
  const inside = win32.relative(root.value, joined);
  const leaves = inside === ".." || inside.startsWith("..\\") || win32.isAbsolute(inside);
  return leaves ? refused("outsideFolder") : accepted(joined);
}
