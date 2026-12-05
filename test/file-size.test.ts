// No source file grows very large again (FR4.1): the team's limit is about 500 lines, and this check fails above 550.
// node --test test/file-size.test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const TMP = join(import.meta.dirname, "tmp");
const MAX_LINES = 550;
const FOLDERS = ["src", "test"];
const SOURCE = /\.(?:[cm]?[jt]sx?|css|html)$/;
/** Made by the tests, not written by anyone (see .gitignore). */
const GENERATED = ["test/out", "test/e2e-out", "test/tmp", "test/fixtures"];
/** The translations are data: one file for each language. */
const EXCEPTIONS = ["src/shared/i18n/en.ts", "src/shared/i18n/es.ts", "src/shared/i18n/pt.ts"];

/** Every source file of `folder` and its subfolders, as paths from `root`. */
function sourcePaths(root: string, folder: string): string[] {
  return readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return GENERATED.includes(path) ? [] : sourcePaths(root, path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

/** The number of lines of a text; the line break at the end of the file starts no new line. */
function lineCount(text: string): number {
  if (text === "") return 0;
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}

/** The files over the limit, each with its number of lines. */
function longFiles(root: string, folders: string[]): string[] {
  return folders
    .flatMap((folder) => sourcePaths(root, folder))
    .filter((path) => !EXCEPTIONS.includes(path))
    .map((path) => ({ path, lines: lineCount(readFileSync(join(root, path), "utf8")) }))
    .filter(({ lines }) => lines > MAX_LINES)
    .map(({ path, lines }) => `${path}: ${lines} lines`)
    .sort();
}

/** Builds a project with `files` (path and number of lines) under test/tmp, hands it to `fn`, and removes it. */
function withProject(files: Record<string, number>, fn: (root: string) => void): void {
  mkdirSync(TMP, { recursive: true });
  const root = mkdtempSync(join(TMP, "size-"));
  try {
    for (const [path, lines] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), "line\n".repeat(lines));
    }
    fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("no file under src/ or test/ is over 550 lines, except the three translation files", () => {
  assert.deepEqual(longFiles(ROOT, FOLDERS), []);
});

test("the check finds the files it must look at", () => {
  const found = FOLDERS.flatMap((folder) => sourcePaths(ROOT, folder));
  const expected = [
    "src/engine/core.ts",
    "src/engine/topics/text-editing.ts",
    "src/main/index.ts",
    "src/preload/index.ts",
    "src/renderer/index.html",
    "src/renderer/src/PageView.tsx",
    "src/renderer/src/styles/print.css",
    "src/shared/i18n.ts",
    ...EXCEPTIONS,
    "test/e2e.mjs",
    "test/e2e/main-case.mjs",
    "test/file-size.test.ts",
  ];
  for (const path of expected) assert.ok(found.includes(path), `${path} was not found`);
  for (const path of found) assert.ok(!GENERATED.some((folder) => path.startsWith(`${folder}/`)), path);
  assert.throws(() => longFiles(ROOT, ["no-such-folder"]), /ENOENT/, "a missing folder is an error, not a pass");
});

test("a long file is reported by name, and one at the limit is not", () => {
  const files = { "src/deep/er/long.tsx": 551, "src/ok.ts": 550, "src/short.css": 1, "src/notes.txt": 900 };
  withProject(files, (root) => assert.deepEqual(longFiles(root, ["src"]), ["src/deep/er/long.tsx: 551 lines"]));
  withProject({ "src/a.css": 600, "test/b.mjs": 700 }, (root) => {
    assert.deepEqual(longFiles(root, FOLDERS), ["src/a.css: 600 lines", "test/b.mjs: 700 lines"]);
  });
  assert.equal(lineCount(""), 0);
  assert.equal(lineCount("one"), 1, "a last line with no line break counts");
  assert.equal(lineCount("one\ntwo\n"), 2);
});

test("the exception covers only the three translation files", () => {
  const files = {
    "src/shared/i18n/pt.ts": 900,
    "src/shared/i18n/en.ts": 900,
    "src/shared/i18n/es.ts": 900,
    "src/shared/i18n/fr.ts": 900,
    "src/shared/i18n/more/pt.ts": 900,
    "src/shared/i18n.ts": 900,
    "src/pt.ts": 900,
  };
  withProject(files, (root) => {
    assert.deepEqual(longFiles(root, ["src"]), [
      "src/pt.ts: 900 lines",
      "src/shared/i18n.ts: 900 lines",
      "src/shared/i18n/fr.ts: 900 lines",
      "src/shared/i18n/more/pt.ts: 900 lines",
    ]);
  });
});
