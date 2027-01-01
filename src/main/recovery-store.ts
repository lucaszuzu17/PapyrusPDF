// Crash-recovery drafts (offline auto-save): one PDF file per draft plus an index, `index.json`,
// in a folder of the user's profile. Every function takes that folder, so tests can use a temporary one.
// The index format is the one written by 1.0.2, so drafts saved before the upgrade still load (NFR4).
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { open, readFile, rename, rm } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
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

/** Metadata of a recovery draft (without its PDF bytes). */
export interface DraftMeta {
  id: string;
  name: string;
  origPath: string | null;
}

/** A draft as the renderer sends it. */
export interface DraftInput extends DraftMeta {
  bytes: Uint8Array;
}

/** Optional filesystem hooks so fault-injection tests can simulate ENOSPC, EBUSY/EPERM, and mid-write crashes. */
export interface RecoveryFsOps {
  writeAndSync?: (path: string, data: Uint8Array | string) => Promise<void>;
  rename?: (from: string, to: string) => Promise<void>;
  readFile?: (path: string) => Promise<Uint8Array>;
  readText?: (path: string) => Promise<string>;
  rm?: (path: string) => Promise<void>;
  exists?: (path: string) => boolean;
  mkdir?: (dir: string) => void;
  delay?: (ms: number) => Promise<void>;
  maxRetries?: number;
  /** Test hook called after key durability boundaries (e.g. "after-draft-sync", "after-draft-rename"). */
  onStep?: (step: string) => void | Promise<void>;
}

const DEFAULT_RETRIES = 3;
const RETRY_DELAYS_MS = [25, 50, 100];
let tmpSeq = 0;

/** Per-directory async serialization queue so concurrent index updates never clobber one another. */
const dirQueues = new Map<string, Promise<void>>();

const indexPath = (dir: string) => join(dir, "index.json");

/** Safe flat file name for a draft id (`[A-Za-z0-9_-].pdf`). */
export function safeDraftFileName(id: string): string {
  return `${id.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;
}

/** Unique temporary path in the same folder as `basePath`, avoiding collisions across concurrent writes. */
function uniqueTempPath(basePath: string): string {
  return `${basePath}.${process.pid}.${++tmpSeq}.tmp`;
}

/** Allocates a unique temporary file path in `dir` for a worker-direct recovery write. */
export function createDraftTempPath(dir: string, id: string): string {
  if (!id || typeof id !== "string") throw new Error("invalid recovery draft");
  mkdirSync(dir, { recursive: true });
  return uniqueTempPath(join(dir, safeDraftFileName(id)));
}

function errorCode(err: unknown): string | undefined {
  return err && typeof err === "object" && "code" in err ? String((err as { code?: unknown }).code) : undefined;
}

function isTransientLockError(err: unknown): boolean {
  const code = errorCode(err);
  return code === "EBUSY" || code === "EPERM" || code === "EACCES";
}

function isMissingFileError(err: unknown): boolean {
  const code = errorCode(err);
  return code === "ENOENT" || code === "ENOTDIR";
}

const defaultDelay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function withRetry<T>(fn: () => Promise<T>, ops?: RecoveryFsOps): Promise<T> {
  const retries = ops?.maxRetries ?? DEFAULT_RETRIES;
  const delay = ops?.delay ?? defaultDelay;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientLockError(err) || attempt === retries) throw err;
      await delay(RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]);
    }
  }
  throw lastError;
}

/** Serializes async index read-modify-write operations on the same recovery directory. */
async function withDirLock<T>(dir: string, fn: () => Promise<T>): Promise<T> {
  const key = resolve(dir).toLowerCase();
  const prev = dirQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const tail = prev.then(() => gate);
  dirQueues.set(key, tail);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (dirQueues.get(key) === tail) dirQueues.delete(key);
  }
}

async function defaultWriteAndSync(filePath: string, data: Uint8Array | string): Promise<void> {
  const fh = await open(filePath, "w");
  try {
    await fh.writeFile(data);
    await fh.sync();
  } finally {
    await fh.close();
  }
}

function writeTextSyncedSync(filePath: string, text: string): void {
  const fd = openSync(filePath, "w");
  try {
    writeFileSync(fd, text, "utf8");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

async function safeUnlink(filePath: string, ops?: RecoveryFsOps): Promise<void> {
  const remove = ops?.rm ?? ((p: string) => rm(p, { force: true }));
  await remove(filePath).catch(() => {});
}

/** A usable index entry: string id and a plain file name (no folder part) that exists in `dir`. */
const usable = (dir: string, e: unknown, exists: (p: string) => boolean = existsSync): e is RecoveryEntry => {
  if (!e || typeof e !== "object") return false;
  const { id, file } = e as Partial<RecoveryEntry>;
  return typeof id === "string" && typeof file === "string" && !/[\\/]/.test(file) && exists(join(dir, file));
};

function parseRecoveryList(dir: string, text: string, exists: (p: string) => boolean = existsSync): RecoveryEntry[] {
  try {
    const raw: unknown = JSON.parse(text);
    return Array.isArray(raw) ? raw.filter((e) => usable(dir, e, exists)) : [];
  } catch (e) {
    console.error("[recovery] unreadable index.json, ignoring it:", e instanceof Error ? e.message : e);
    return [];
  }
}

/** Entries of the index whose draft file still exists; a missing or unreadable index gives an empty list. */
export function readRecoveryList(dir: string): RecoveryEntry[] {
  let text: string;
  try {
    text = readFileSync(indexPath(dir), "utf8");
  } catch {
    return []; // no index yet or unreadable: list callers degrade to empty
  }
  return parseRecoveryList(dir, text);
}

/**
 * Strict sync reader for mutators: returns `[]` only on missing/corrupt index, and throws on I/O or lock errors
 * so a transient read failure never wipes other sessions' entries from `index.json`.
 */
function readRecoveryListStrictSync(dir: string): RecoveryEntry[] {
  let text: string;
  try {
    text = readFileSync(indexPath(dir), "utf8");
  } catch (err) {
    if (isMissingFileError(err)) return [];
    throw err;
  }
  return parseRecoveryList(dir, text);
}

/**
 * Strict async reader for mutators: retries transient Windows lock errors and throws if the index still cannot
 * be read, preventing data loss of unrelated drafts.
 */
async function readRecoveryListStrictAsync(dir: string, ops?: RecoveryFsOps): Promise<RecoveryEntry[]> {
  const readText = ops?.readText ?? ((p: string) => readFile(p, "utf8"));
  const exists = ops?.exists ?? existsSync;
  let text: string;
  try {
    text = await withRetry(() => readText(indexPath(dir)), ops);
  } catch (err) {
    if (isMissingFileError(err)) return [];
    throw err;
  }
  return parseRecoveryList(dir, text, exists);
}

/** Replaces the index atomically (write + fsync unique temp file, then rename into place). Throws on disk errors. */
export function writeRecoveryList(dir: string, list: RecoveryEntry[]): void {
  mkdirSync(dir, { recursive: true });
  const target = indexPath(dir);
  const tmp = uniqueTempPath(target);
  try {
    writeTextSyncedSync(tmp, JSON.stringify(list, null, 1));
    renameSync(tmp, target);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

async function writeRecoveryListAsync(dir: string, list: RecoveryEntry[], ops?: RecoveryFsOps): Promise<void> {
  const mkdir = ops?.mkdir ?? ((d: string) => mkdirSync(d, { recursive: true }));
  const writeSyncFn = ops?.writeAndSync ?? defaultWriteAndSync;
  const renameFn = ops?.rename ?? rename;
  mkdir(dir);
  const target = indexPath(dir);
  const tmp = uniqueTempPath(target);
  try {
    await writeSyncFn(tmp, JSON.stringify(list, null, 1));
    await ops?.onStep?.("after-index-sync");
    await withRetry(() => renameFn(tmp, target), ops);
    await ops?.onStep?.("after-index-rename");
  } catch (err) {
    await safeUnlink(tmp, ops);
    throw err;
  }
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

/**
 * Commits a pre-written, fsynced temporary draft file atomically into `dir` and updates `index.json`.
 * Preserves the previous draft on disk if rename or index update fails, and cleans up `tmpPath` on error.
 */
export async function commitDraftFromTemp(
  dir: string,
  tmpPath: string,
  meta: DraftMeta,
  now = Date.now(),
  ops?: RecoveryFsOps,
): Promise<void> {
  if (!meta || typeof meta.id !== "string" || !meta.id) {
    await safeUnlink(tmpPath, ops);
    throw new Error("invalid recovery draft");
  }
  const mkdir = ops?.mkdir ?? ((d: string) => mkdirSync(d, { recursive: true }));
  const renameFn = ops?.rename ?? rename;
  const file = safeDraftFileName(meta.id);
  const target = join(dir, file);

  await withDirLock(dir, async () => {
    mkdir(dir);
    try {
      await withRetry(() => renameFn(tmpPath, target), ops);
      await ops?.onStep?.("after-draft-rename");
    } catch (err) {
      await safeUnlink(tmpPath, ops);
      throw err;
    }
    const list = (await readRecoveryListStrictAsync(dir, ops)).filter((x) => x.id !== meta.id);
    list.push({
      id: meta.id,
      name: String(meta.name ?? ""),
      origPath: typeof meta.origPath === "string" ? meta.origPath : null,
      savedAt: now,
      file,
    });
    await writeRecoveryListAsync(dir, list, ops);
  });
}

/** Writes one draft atomically (unique temp + fsync + rename) and records it in the index. */
export async function saveDraft(dir: string, entry: DraftInput, now = Date.now(), ops?: RecoveryFsOps): Promise<void> {
  if (!entry || typeof entry.id !== "string" || !entry.id || !(entry.bytes instanceof Uint8Array))
    throw new Error("invalid recovery draft");
  const mkdir = ops?.mkdir ?? ((d: string) => mkdirSync(d, { recursive: true }));
  const writeSyncFn = ops?.writeAndSync ?? defaultWriteAndSync;
  mkdir(dir);
  const file = safeDraftFileName(entry.id);
  const tmp = uniqueTempPath(join(dir, file));
  try {
    await writeSyncFn(tmp, entry.bytes);
    await ops?.onStep?.("after-draft-sync");
  } catch (err) {
    await safeUnlink(tmp, ops);
    throw err;
  }
  await commitDraftFromTemp(dir, tmp, { id: entry.id, name: entry.name, origPath: entry.origPath }, now, ops);
}

/**
 * Atomically transfers an existing draft from `oldId` to `newId` (used during restore).
 * Writes and fsyncs the new file first, swaps `oldId -> newId` in a single atomic `index.json` replacement,
 * and deletes the old file afterwards: zero IPC byte bounce, zero duplicate-draft window, zero missing window.
 */
export async function adoptDraft(
  dir: string,
  oldId: string,
  newId: string,
  newMeta?: Partial<Pick<DraftMeta, "name" | "origPath">>,
  now = Date.now(),
  ops?: RecoveryFsOps,
): Promise<boolean> {
  if (!oldId || typeof oldId !== "string" || !newId || typeof newId !== "string")
    throw new Error("invalid recovery draft");
  const readBytes = ops?.readFile ?? (async (p: string) => new Uint8Array(await readFile(p)));
  const writeSyncFn = ops?.writeAndSync ?? defaultWriteAndSync;
  const renameFn = ops?.rename ?? rename;
  const mkdir = ops?.mkdir ?? ((d: string) => mkdirSync(d, { recursive: true }));

  return withDirLock(dir, async () => {
    const list = await readRecoveryListStrictAsync(dir, ops);
    const old = list.find((x) => x.id === oldId);
    if (!old) return false;
    if (oldId === newId) return true;

    mkdir(dir);
    const oldPath = join(dir, old.file);
    const newFile = safeDraftFileName(newId);
    const newTarget = join(dir, newFile);
    const tmp = uniqueTempPath(newTarget);
    const bytes = await withRetry(() => readBytes(oldPath), ops);
    try {
      await writeSyncFn(tmp, bytes);
      await ops?.onStep?.("after-adopt-sync");
      await withRetry(() => renameFn(tmp, newTarget), ops);
      await ops?.onStep?.("after-adopt-rename");
    } catch (err) {
      await safeUnlink(tmp, ops);
      throw err;
    }

    const next = list.filter((x) => x.id !== oldId && x.id !== newId);
    next.push({
      id: newId,
      name: newMeta?.name !== undefined ? String(newMeta.name) : old.name,
      origPath: newMeta?.origPath !== undefined ? newMeta.origPath : old.origPath,
      savedAt: now,
      file: newFile,
    });
    await writeRecoveryListAsync(dir, next, ops);
    if (old.file !== newFile) await safeUnlink(oldPath, ops);
    return true;
  });
}

export async function loadDraft(
  dir: string,
  id: string,
  ops?: RecoveryFsOps,
): Promise<{ name: string; origPath: string | null; bytes: Uint8Array } | null> {
  const item = readRecoveryList(dir).find((x) => x.id === id);
  if (!item) return null;
  const readBytes = ops?.readFile ?? (async (p: string) => new Uint8Array(await readFile(p)));
  const bytes = await withRetry(() => readBytes(join(dir, item.file)), ops);
  return { name: item.name, origPath: item.origPath, bytes };
}

/** Removes any legacy (`file.tmp`) or unique (`file.<pid>.<seq>.tmp`) temp copies belonging to `file`. */
function removeDraftTempFiles(dir: string, file: string): void {
  rmSync(join(dir, `${file}.tmp`), { force: true });
  const prefix = `${basename(file)}.`;
  try {
    for (const name of readdirSync(dir)) {
      if (name.startsWith(prefix) && name.endsWith(".tmp")) rmSync(join(dir, name), { force: true });
    }
  } catch {
    /* folder may not exist yet */
  }
}

/** Removes one draft (its file, temp copies, and its index entry); the other drafts are left as they are. */
export function deleteDraft(dir: string, id: string): void {
  const list = readRecoveryListStrictSync(dir);
  const hit = list.find((x) => x.id === id);
  const file = hit?.file ?? safeDraftFileName(id);
  removeDraftTempFiles(dir, file);
  if (!hit) return;
  rmSync(join(dir, hit.file), { force: true });
  writeRecoveryList(
    dir,
    list.filter((x) => x.id !== id),
  );
}

/**
 * Async version of `deleteDrafts`, serialized through `withDirLock` with `EBUSY`/`EPERM`/`EACCES` retry on
 * index reads and renames so IPC delete/clear never races concurrent saves or adopts.
 */
export async function deleteDraftsAsync(dir: string, ids: Iterable<string>, ops?: RecoveryFsOps): Promise<void> {
  const drop = new Set(ids);
  if (drop.size === 0) return;
  await withDirLock(dir, async () => {
    const list = await readRecoveryListStrictAsync(dir, ops);
    for (const id of drop) {
      const file = list.find((x) => x.id === id)?.file ?? safeDraftFileName(id);
      await safeUnlink(join(dir, file), ops);
      removeDraftTempFiles(dir, file);
    }
    if (list.some((x) => drop.has(x.id))) {
      await writeRecoveryListAsync(
        dir,
        list.filter((x) => !drop.has(x.id)),
        ops,
      );
    }
  });
}

/** Async version of `deleteDraft`, serialized through `withDirLock` with lock-error retries. */
export async function deleteDraftAsync(dir: string, id: string, ops?: RecoveryFsOps): Promise<void> {
  await deleteDraftsAsync(dir, [id], ops);
}

/**
 * Removes the given drafts (file, any half-written `.tmp` copies, and index entry) and leaves every other draft.
 * Used on a clean exit with the ids this session saved, so an earlier session's unrestored drafts survive (R1),
 * and by Restore / Dismiss with the ids that were offered, so this session's own drafts are kept.
 */
export function deleteDrafts(dir: string, ids: Iterable<string>): void {
  const drop = new Set(ids);
  if (drop.size === 0) return;
  const list = readRecoveryListStrictSync(dir);
  for (const id of drop) {
    const file = list.find((x) => x.id === id)?.file ?? safeDraftFileName(id);
    rmSync(join(dir, file), { force: true });
    removeDraftTempFiles(dir, file);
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
