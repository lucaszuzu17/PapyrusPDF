// The recent files list on disk (FR5.5, ADR-003). The list of 1.0.2 and earlier, under its old name, is read while
// there is no new one; it stays on disk for a return to that version, without what the person took off the list.
// No Electron import, so the tests can load it in Node.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { RECENT_FILES } from "../shared/settings-migration.ts";

export interface Recent {
  path: string;
  name: string;
  page: number;
  when: number;
}

const newFile = (dir: string) => join(dir, RECENT_FILES.newName);
const legacyFile = (dir: string) => join(dir, RECENT_FILES.legacyName);

/** The files of the profile folder `dir` that may hold the list: the new one and the old one. */
export const recentFiles = (dir: string): string[] => [newFile(dir), legacyFile(dir)];

export const samePath = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase();

/** The list in `file`, or null when there is none to read (no file, or a damaged one). */
function listIn(file: string): Recent[] | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(raw) ? raw.filter((r) => r && typeof r.path === "string") : null;
  } catch {
    return null;
  }
}

function write(file: string, list: Recent[]): void {
  try {
    writeFileSync(file, JSON.stringify(list, null, 1));
  } catch (e) {
    console.error("[recent-files]", e);
  }
}

/** Leaves in the old file only what `keep` accepts. A damaged old file is not touched, and none is made. */
function cutLegacy(dir: string, keep: (r: Recent) => boolean): void {
  const old = listIn(legacyFile(dir));
  if (!old) return;
  const kept = old.filter(keep);
  if (kept.length < old.length) write(legacyFile(dir), kept);
}

/** The recent files. The old file counts only while the new one does not exist: an empty new list is a list. */
export function readRecents(dir: string): Recent[] {
  return listIn(existsSync(newFile(dir)) ? newFile(dir) : legacyFile(dir)) ?? [];
}

export function saveRecents(dir: string, list: Recent[]): void {
  write(newFile(dir), list);
}

/** Takes the file at `path` off the list, in the old file too, and returns the new list. */
export function removeRecent(dir: string, list: Recent[], path: string): Recent[] {
  const others = (r: Recent) => !samePath(r.path, path);
  const kept = list.filter(others);
  saveRecents(dir, kept);
  cutLegacy(dir, others);
  return kept;
}

/** Empties the list, in the old file too. */
export function clearRecents(dir: string): Recent[] {
  saveRecents(dir, []);
  cutLegacy(dir, () => false);
  return [];
}
