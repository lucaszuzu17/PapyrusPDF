// The source files of a folder, for the tests that prove a rule by reading the code.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const CODE = /\.(?:tsx?|mjs)$/;

export type SourceFile = { path: string; text: string };

const read = (path: string): SourceFile => ({ path, text: readFileSync(join(ROOT, path), "utf8") });

/** Every code file under `folder` (from the workspace root, subfolders included), in order of path. */
export function sourceFiles(folder: string): SourceFile[] {
  return readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .map((name) => `${folder}/${name.replaceAll("\\", "/")}`)
    .filter((path) => CODE.test(path) && statSync(join(ROOT, path)).isFile())
    .sort()
    .map(read);
}

/** The click-through tests: the entry point and every scenario. */
export function clickThroughFiles(): SourceFile[] {
  return [read("test/e2e.mjs"), ...sourceFiles("test/e2e")];
}
