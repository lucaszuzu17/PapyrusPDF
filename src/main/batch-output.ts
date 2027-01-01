// Where a batch result is written. Writing to `join(outDir, name)` overwrote the source file when the
// output folder was the source folder (R3, FR6.3). A taken name now gets a suffix instead:
// `name.pdf`, then `name (processed).pdf`, `name (processed 2).pdf`, and so on.
import { closeSync, existsSync, fsyncSync, linkSync, openSync, rmSync, writeSync } from "node:fs";
import { extname, join } from "node:path";

/** Used when the translated suffix is missing or not usable in a file name. */
export const DEFAULT_SUFFIX = "processed";

/** Characters Windows does not allow in a file name, plus control characters. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are exactly what is rejected here.
const BAD_NAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/;

/** The suffix word to use: the given one when it is safe in a file name, otherwise `DEFAULT_SUFFIX`. */
export function safeSuffix(suffix: unknown): string {
  if (typeof suffix !== "string") return DEFAULT_SUFFIX;
  const s = suffix.trim();
  return s && s.length <= 40 && !BAD_NAME_CHARS.test(s) ? s : DEFAULT_SUFFIX;
}

export interface OutputPathOptions {
  /** The translated word for "processed" (from the i18n dictionaries). */
  suffix?: string;
  /** Output paths already produced earlier in the same batch. */
  taken?: Iterable<string>;
}

export interface WriteBatchOutputOptions extends OutputPathOptions {
  /** Maximum EEXIST retries when an external process creates the candidate path concurrently. */
  maxRetries?: number;
  exists?: (path: string) => boolean;
  /** Exclusive file creator for tests; must throw an error with `code: "EEXIST"` if `path` already exists. */
  writeExclusive?: (path: string, bytes: Uint8Array) => void;
}

/** Most suffixed names tried before giving up, so a broken `exists` check can never loop forever. */
const MAX_ATTEMPTS = 10_000;
const DEFAULT_EEXIST_RETRIES = 100;
let batchTmpSeq = 0;

/**
 * A path in `outDir` for the result of `fileName` that is neither an existing file (a source included)
 * nor a path produced earlier in the same batch. Names are compared without case, as Windows does.
 */
export function resolveOutputPath(
  outDir: string,
  fileName: string,
  exists: (path: string) => boolean,
  opts: OutputPathOptions = {},
): string {
  const suffix = safeSuffix(opts.suffix ?? DEFAULT_SUFFIX);
  const used = new Set(Array.from(opts.taken ?? [], (p) => p.toLowerCase()));
  const free = (p: string) => !used.has(p.toLowerCase()) && !exists(p);
  const first = join(outDir, fileName);
  if (free(first)) return first;
  const ext = extname(fileName);
  const stem = ext ? fileName.slice(0, -ext.length) : fileName;
  for (let n = 1; n <= MAX_ATTEMPTS; n++) {
    const candidate = join(outDir, `${stem} (${n === 1 ? suffix : `${suffix} ${n}`})${ext}`);
    if (free(candidate)) return candidate;
  }
  throw new Error(`no free output name for ${fileName}`);
}

function errorCode(err: unknown): string | undefined {
  return err && typeof err === "object" && "code" in err ? String((err as { code?: unknown }).code) : undefined;
}

function writeAllSynced(fd: number, bytes: Uint8Array): void {
  let offset = 0;
  while (offset < bytes.byteLength) {
    offset += writeSync(fd, bytes, offset, bytes.byteLength - offset);
  }
  fsyncSync(fd);
}

/**
 * Writes `bytes` exclusively to `target` without ever overwriting an existing file.
 * Uses a synced temp file + atomic `linkSync` (which fails with `EEXIST` if `target` already exists),
 * falling back to `wx` creation on filesystems without hard links (FAT32 / certain network shares).
 */
function defaultWriteExclusive(target: string, bytes: Uint8Array): void {
  const tmp = `${target}.papyrus-${process.pid}-${++batchTmpSeq}.tmp`;
  let tmpCreated = false;
  try {
    const fd = openSync(tmp, "wx");
    tmpCreated = true;
    try {
      writeAllSynced(fd, bytes);
    } finally {
      closeSync(fd);
    }
    try {
      linkSync(tmp, target);
      return;
    } catch (err) {
      const code = errorCode(err);
      if (code === "EEXIST") throw err;
      if (code !== "EPERM" && code !== "EXDEV" && code !== "ENOTSUP" && code !== "ENOSYS") throw err;
    }
  } finally {
    if (tmpCreated) rmSync(tmp, { force: true });
  }
  // Filesystem does not support hard links: create `target` exclusively with "wx" and remove it if write fails.
  const fd = openSync(target, "wx");
  let ok = false;
  try {
    writeAllSynced(fd, bytes);
    ok = true;
  } finally {
    closeSync(fd);
    if (!ok) rmSync(target, { force: true });
  }
}

/**
 * Resolves a collision-free output path in `outDir` and writes `bytes` exclusively.
 * If another process creates the candidate path between `resolveOutputPath` and the write (`EEXIST`),
 * adds that path to the taken set and advances to the next `(processed N)` name instead of failing.
 */
export function writeBatchOutputExclusive(
  outDir: string,
  fileName: string,
  bytes: Uint8Array,
  opts: WriteBatchOutputOptions = {},
): string {
  const exists = opts.exists ?? existsSync;
  const writeExclusive = opts.writeExclusive ?? defaultWriteExclusive;
  const maxRetries = opts.maxRetries ?? DEFAULT_EEXIST_RETRIES;
  const taken = new Set(opts.taken ?? []);
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const candidate = resolveOutputPath(outDir, fileName, exists, { suffix: opts.suffix, taken });
    try {
      writeExclusive(candidate, bytes);
      return candidate;
    } catch (err) {
      if (errorCode(err) !== "EEXIST") throw err;
      taken.add(candidate);
    }
  }
  throw new Error(`no free output name for ${fileName}`);
}
