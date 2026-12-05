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

/** A full path on a drive or a network share: not empty, not relative, no NUL, not a device (`\\.\`). */
export function checkPath(value: unknown): Checked<string> {
  return isAbsoluteFilePath(value) ? accepted(value) : refused("badPath");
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
