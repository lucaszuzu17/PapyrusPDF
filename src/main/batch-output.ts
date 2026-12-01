// Where a batch result is written. Writing to `join(outDir, name)` overwrote the source file when the
// output folder was the source folder (R3, FR6.3). A taken name now gets a suffix instead:
// `name.pdf`, then `name (processed).pdf`, `name (processed 2).pdf`, and so on.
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

/** Most suffixed names tried before giving up, so a broken `exists` check can never loop forever. */
const MAX_ATTEMPTS = 10_000;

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
