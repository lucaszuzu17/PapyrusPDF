// Every window runs sandboxed and without Node, and the preload fits in a sandbox (ADR-005, FR6.5).
// node --test test/window-security.test.ts
// The click-through tests (test/e2e.mjs) check that the running window really is sandboxed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sourceFiles } from "./source-files.ts";

const read = (path: string) => readFileSync(join(import.meta.dirname, "..", path), "utf8");

/** The text of each `webPreferences: { ... }` block (none of them holds another object). */
function webPreferencesOf(source: string): string[] {
  return [...source.matchAll(/webPreferences:\s*\{([^{}]*)\}/g)].map((match) => match[1]);
}

/** The modules a file loads at run time: `import type` leaves nothing in the built code. */
function runtimeImportsOf(source: string): string[] {
  const statements = source.matchAll(/^import\s+(type\s)?[^;]*?["']([^"']+)["'];/gm);
  return [...statements].filter((match) => !match[1]).map((match) => match[2]);
}

test("every window is sandboxed, isolated and without Node", () => {
  let total = 0;
  for (const { path, text } of sourceFiles("src/main")) {
    const windows = text.split("new BrowserWindow(").length - 1;
    const blocks = webPreferencesOf(text);
    total += windows;
    assert.equal(blocks.length, windows, `every window states its preferences in ${path}`);
    for (const block of blocks) {
      assert.match(block, /\bsandbox: true\b/, path);
      assert.match(block, /\bcontextIsolation: true\b/, path);
      assert.match(block, /\bnodeIntegration: false\b/, path);
    }
  }
  assert.ok(total >= 3, "the main, print and conversion windows");
});

test("the preload is one CommonJS file, which is all a sandboxed window can load", () => {
  const preloads = sourceFiles("src/main").flatMap(({ text }) =>
    [...text.matchAll(/\bpreload: .*/g)].map(([use]) => use),
  );
  assert.equal(preloads.length, 1, "one window has a preload");
  assert.match(preloads[0], /preload: join\(here, "\.\.\/preload\/index\.cjs"\)/);
  const preload = /preload: \{([\s\S]*?)\n {4}\},/.exec(read("electron.vite.config.ts"))?.[1] ?? "";
  assert.match(preload, /format: "cjs"/);
  assert.match(preload, /entryFileNames: "\[name\]\.cjs"/);
});

test("the preload loads nothing but electron at run time", () => {
  const source = read("src/preload/index.ts");
  assert.deepEqual(runtimeImportsOf(source), ["electron"]);
  assert.doesNotMatch(source, /\brequire\(|\bimport\(|\bprocess\.|["']node:/, "no Node in a sandboxed preload");
});

test("the checks above notice an unsafe window and an extra module", () => {
  const unsafe = 'new BrowserWindow({ webPreferences: { preload: "a", sandbox: false } });';
  assert.deepEqual(webPreferencesOf(unsafe), [' preload: "a", sandbox: false ']);
  const imports = 'import type { A } from "./a.ts";\nimport { b } from "./b.ts";\nimport "./c.ts";\n';
  assert.deepEqual(runtimeImportsOf(imports), ["./b.ts", "./c.ts"]);
});
