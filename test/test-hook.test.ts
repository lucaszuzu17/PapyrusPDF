// The published build has no way to load outside code: the click-through hook is only in the test build (R6, FR6.6).
// node --test test/test-hook.test.ts
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { findTestHook } from "../build/check-no-test-hook.ts";
import { createTestHook, TEST_HOOK_MARKER } from "../src/main/test-hook.ts";
import { sourceFiles } from "./source-files.ts";

const ROOT = join(import.meta.dirname, "..");
const TMP = join(import.meta.dirname, "tmp");

/** Builds a folder with `files` under test/tmp, hands it to `fn`, and removes it afterwards. */
function withFolder(files: Record<string, string>, fn: (folder: string) => void): void {
  mkdirSync(TMP, { recursive: true });
  const folder = mkdtempSync(join(TMP, "hook-"));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, name)), { recursive: true });
      writeFileSync(join(folder, name), text);
    }
    fn(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The commands of a package.json script, in order. */
function stepsOf(script: string): string[] {
  const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    scripts: Record<string, string | undefined>;
  };
  const command = scripts[script];
  assert.ok(command, `package.json has no ${script} script`);
  return command.split("&&").map((step) => step.trim());
}

test("a build that contains the hook is reported, wherever it is (R6)", () => {
  // The line the published build of 1.0.2 has: it loads and runs whatever module the variable names.
  // The old name of the variable is as bad as the new one.
  for (const name of ["PAPYRUS_E2E", "PAPIRO_E2E"]) {
    withFolder({ "main/index.js": `const e2eScript = process.env.${name}; import(e2eScript);` }, (folder) => {
      assert.deepEqual(findTestHook(folder), [`${join("main", "index.js")}: ${name}`]);
    });
  }
  const files = { "main/index.js": "start();", "main/chunks/hook.mjs": `const marker = "${TEST_HOOK_MARKER}";` };
  withFolder(files, (folder) => {
    assert.deepEqual(findTestHook(folder), [`${join("main", "chunks", "hook.mjs")}: ${TEST_HOOK_MARKER}`]);
  });
  withFolder(
    { "main/index.js": "export function createTestHook() { return process.env.PAPYRUS_E2E_PACKAGED; }" },
    (folder) => {
      const found = findTestHook(folder);
      assert.ok(found.some((x) => x.endsWith(": createTestHook")));
      assert.ok(found.some((x) => x.endsWith(": PAPYRUS_E2E_PACKAGED")));
    },
  );
  const naming = sourceFiles("src/main").filter(({ text }) => /PAPYRUS_E2E|PAPIRO_E2E/.test(text));
  assert.deepEqual(
    naming.map(({ path }) => path),
    ["src/main/test-hook.ts"],
    "only the hook's own file reads the test script's name",
  );
  assert.ok(!naming[0].text.includes("PAPIRO_E2E"), "the old variable is no longer read");
});

test("a clean build passes", () => {
  const files = {
    "main/index.js": 'ipcMain.handle("is-e2e", () => false);',
    "renderer/index.html": "<!doctype html>",
    "renderer/assets/index.css": ".page {}",
  };
  withFolder(files, (folder) => assert.deepEqual(findTestHook(folder), []));
});

test("a missing folder, an empty one, or one with no code is an error, not a pass", () => {
  assert.throws(() => findTestHook(join(TMP, "no-such-build")), /Missing build folder/);
  withFolder({}, (folder) => assert.throws(() => findTestHook(folder), /No built code/));
  withFolder({ "notes.txt": "PAPYRUS_E2E" }, (folder) => {
    assert.throws(() => findTestHook(folder), /No built code/);
    assert.throws(() => findTestHook(join(folder, "notes.txt")), /Missing build folder/, "a file is not a build");
  });
});

test("the dist script checks the build for the hook before packaging it", () => {
  const steps = stepsOf("dist");
  const build = steps.indexOf("electron-vite build");
  const check = steps.indexOf("node build/check-no-test-hook.ts");
  const packaging = steps.findIndex((step) => step.startsWith("electron-builder"));
  assert.ok(build !== -1 && build < check && check < packaging, `unexpected order: ${steps.join(" | ")}`);
  assert.deepEqual(
    stepsOf("build"),
    ["electron-vite build", "node build/check-no-test-hook.ts"],
    "the published build has no test mode and checks for the hook",
  );
});

test("the click-through scripts use the test build, in its own folders", () => {
  assert.deepEqual(stepsOf("build:e2e"), ["electron-vite build --mode e2e"]);
  assert.equal(stepsOf("e2e")[0], "npm run build:e2e");
  const [build, packaging] = stepsOf("dist:e2e");
  assert.equal(build, "npm run build:e2e");
  assert.match(packaging, /^electron-builder --win dir /, "an unpacked app, never an installer");
  assert.match(packaging, /-c\.directories\.output=dist-test /);
  assert.match(packaging, /-c\.extraMetadata\.main=\.\/out-test\/main\/index\.js/);

  const runner = readFileSync(join(ROOT, "test/run-e2e.mjs"), "utf8");
  assert.deepEqual(
    [...runner.matchAll(/"((?:out|dist)[\w-]*)\//g)].map((match) => match[1]).filter((name) => !name.endsWith("-test")),
    [],
    "the runner names no published build folder",
  );
  const viteConfig = readFileSync(join(ROOT, "electron.vite.config.ts"), "utf8");
  assert.match(viteConfig, /isTestBuild \? "out-test" : "out"/, "the test build has its own output folder");
});

test("the hook starts only when a test script is named, and packaged only with PAPYRUS_E2E_PACKAGED=1", () => {
  const script = join(ROOT, "test/e2e.mjs");
  assert.equal(createTestHook({}, false), null);
  assert.equal(createTestHook({ PAPYRUS_E2E: "" }, false), null);
  assert.equal(createTestHook({ PAPYRUS_E2E: script }, true), null);
  assert.equal(createTestHook({ PAPYRUS_E2E: script, PAPYRUS_E2E_PACKAGED: "0" }, true), null);
  const oldNames = { PAPIRO_E2E: script, PAPIRO_E2E_PACKAGED: "1" };
  assert.equal(createTestHook(oldNames, false), null, "the old variables no longer start the hook");
  assert.equal(createTestHook({ ...oldNames, PAPYRUS_E2E: script }, true), null, "nor allow it in a packaged app");

  const hook = createTestHook({ PAPYRUS_E2E: script }, false);
  assert.ok(hook, "the hook starts");
  assert.ok(hook.userData.endsWith("papyrus-e2e-profile"), "the tests use a profile of their own");
  assert.deepEqual(hook.answers, { open: [], save: [], folder: [], printTo: null });
  assert.ok(createTestHook({ PAPYRUS_E2E: script, PAPYRUS_E2E_PACKAGED: "1" }, true), "the packaged test build");
});
