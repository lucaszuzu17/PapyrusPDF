// Crash-recovery drafts (offline auto-save): one PDF file per draft plus an index, `index.json`,
// in a folder of the user's profile. Every function takes that folder, so tests can use a temporary one.
// The index format is the one written by 1.0.2, so drafts saved before the upgrade still load (NFR4).
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isLegacyDraftId } from "../shared/recovery-ids.ts";

/** One entry of `index.json`, in the format written since version 1.0.2. */
export interface RecoveryEntry {
  id: string;
  name: string;
  origPath: string | null;
  savedAt: number;
  file: string;
}

/** What the renderer sees of a draft. `isLegacy` is worked out when listing and never stored. */
export interface RecoveryMeta {
  id: string;
  name: string;
  origPath: string | null;
  savedAt: number;
  isLegacy: boolean;
}

/** A draft as the renderer sends it. */
export interface DraftInput {
  id: string;
  name: string;
  origPath: string | null;
  bytes: Uint8Array;
}

const indexPath = (dir: string) => join(dir, "index.json");

/** A usable index entry: string id and a plain file name (no folder part) that exists in `dir`. */
const usable = (dir: string, e: unknown): e is RecoveryEntry => {
  if (!e || typeof e !== "object") return false;
  const { id, file } = e as Partial<RecoveryEntry>;
  return typeof id === "string" && typeof file === "string" && !/[\\/]/.test(file) && existsSync(join(dir, file));
};

/** Entries of the index whose draft file still exists; a missing or unreadable index gives an empty list. */
export function readRecoveryList(dir: string): RecoveryEntry[] {
  let text: string;
  try {
    text = readFileSync(indexPath(dir), "utf8");
  } catch {
    return []; // no index yet: no drafts
  }
  try {
    const raw: unknown = JSON.parse(text);
    return Array.isArray(raw) ? raw.filter((e) => usable(dir, e)) : [];
  } catch (e) {
    console.error("[recovery] unreadable index.json, ignoring it:", e instanceof Error ? e.message : e);
    return [];
  }
}

/** Replaces the index atomically (write a temporary file, then rename it into place). Throws on disk errors. */
export function writeRecoveryList(dir: string, list: RecoveryEntry[]): void {
  mkdirSync(dir, { recursive: true });
  const tmp = `${indexPath(dir)}.tmp`;
  writeFileSync(tmp, JSON.stringify(list, null, 1));
  renameSync(tmp, indexPath(dir));
}

export function listDrafts(dir: string): RecoveryMeta[] {
  return readRecoveryList(dir).map(({ id, name, origPath, savedAt }) => ({
    id,
    name,
    origPath,
    savedAt,
    isLegacy: isLegacyDraftId(id),
  }));
}

/** Writes one draft atomically and records it in the index, replacing an earlier copy with the same id. */
export async function saveDraft(dir: string, entry: DraftInput, now = Date.now()): Promise<void> {
  if (!entry || typeof entry.id !== "string" || !entry.id || !(entry.bytes instanceof Uint8Array))
    throw new Error("invalid recovery draft");
  mkdirSync(dir, { recursive: true });
  const safe = entry.id.replace(/[^A-Za-z0-9_-]/g, "_");
  const file = `${safe}.pdf`;
  const target = join(dir, file);
  const tmp = `${target}.tmp`;
  await writeFile(tmp, entry.bytes);
  await rename(tmp, target);
  const list = readRecoveryList(dir).filter((x) => x.id !== entry.id);
  list.push({
    id: entry.id,
    name: String(entry.name ?? ""),
    origPath: typeof entry.origPath === "string" ? entry.origPath : null,
    savedAt: now,
    file,
  });
  writeRecoveryList(dir, list);
}

export async function loadDraft(
  dir: string,
  id: string,
): Promise<{ name: string; origPath: string | null; bytes: Uint8Array } | null> {
  const item = readRecoveryList(dir).find((x) => x.id === id);
  if (!item) return null;
  const bytes = new Uint8Array(await readFile(join(dir, item.file)));
  return { name: item.name, origPath: item.origPath, bytes };
}

/** Removes one draft (its file and its index entry); the other drafts are left as they are. */
export function deleteDraft(dir: string, id: string): void {
  const list = readRecoveryList(dir);
  const hit = list.find((x) => x.id === id);
  if (!hit) return;
  rmSync(join(dir, hit.file), { force: true });
  writeRecoveryList(
    dir,
    list.filter((x) => x.id !== id),
  );
}

/**
 * Removes the given drafts (file, any half-written `.tmp` copy, and index entry) and leaves every other draft.
 * Used on a clean exit with the ids this session saved, so an earlier session's unrestored drafts survive (R1),
 * and by Restore / Dismiss with the ids that were offered, so this session's own drafts are kept.
 */
export function deleteDrafts(dir: string, ids: Iterable<string>): void {
  const drop = new Set(ids);
  if (drop.size === 0) return;
  const list = readRecoveryList(dir);
  for (const id of drop) {
    const file = list.find((x) => x.id === id)?.file ?? `${id.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;
    rmSync(join(dir, file), { force: true });
    rmSync(join(dir, `${file}.tmp`), { force: true });
  }
  if (list.some((x) => drop.has(x.id)))
    writeRecoveryList(
      dir,
      list.filter((x) => !drop.has(x.id)),
    );
}

/** On a clean exit, removes only the drafts this session saved; drafts from earlier sessions stay (R1). */
export function cleanExitDrafts(dir: string, savedThisSession: Iterable<string>): void {
  deleteDrafts(dir, savedThisSession);
}
