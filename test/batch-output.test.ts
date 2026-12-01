// Batch output names: a batch never overwrites a source file or any existing file.
// node --test test/batch-output.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { basename, join } from "node:path";
import { DEFAULT_SUFFIX, resolveOutputPath, safeSuffix } from "../src/main/batch-output.ts";
import { translate, type UiLang } from "../src/shared/i18n.ts";

const folder = join("batch", "docs");
/** An `exists` check over a fixed set of file names in `folder` (Windows compares names without case). */
const onDisk = (...names: string[]) => {
  const set = new Set(names.map((n) => join(folder, n).toLowerCase()));
  return (p: string) => set.has(p.toLowerCase());
};
const nameOf = (p: string) => basename(p);

test("output folder equals the source folder, the original is not overwritten (R3)", () => {
  const exists = onDisk("contract.pdf");
  const out = resolveOutputPath(folder, "contract.pdf", exists);
  assert.notEqual(out.toLowerCase(), join(folder, "contract.pdf").toLowerCase(), "the source must not be the output");
  assert.equal(exists(out), false, "the output must be a file that does not exist yet");
  assert.equal(nameOf(out), "contract (processed).pdf");
  // A free name is used as it is.
  assert.equal(nameOf(resolveOutputPath(folder, "other.pdf", exists)), "other.pdf");
  // Case does not matter on Windows: CONTRACT.PDF is the same file.
  assert.equal(nameOf(resolveOutputPath(folder, "CONTRACT.PDF", exists)), "CONTRACT (processed).PDF");
});

test("two sources with the same file name in one batch get different outputs", () => {
  const exists = onDisk(); // sources live in other folders; the output folder is empty
  const taken: string[] = [];
  for (let i = 0; i < 3; i++) taken.push(resolveOutputPath(folder, "scan.pdf", exists, { taken }));
  assert.deepEqual(taken.map(nameOf), ["scan.pdf", "scan (processed).pdf", "scan (processed 2).pdf"]);
  assert.equal(new Set(taken.map((p) => p.toLowerCase())).size, 3);
});

test("a name with dots and spaces keeps its stem", () => {
  const exists = onDisk("my.report v2.pdf");
  assert.equal(nameOf(resolveOutputPath(folder, "my.report v2.pdf", exists)), "my.report v2 (processed).pdf");
  // No extension at all: the suffix goes at the end.
  assert.equal(nameOf(resolveOutputPath(folder, "README", onDisk("README"))), "README (processed)");
});

test("suffixes keep counting when (processed) and (processed 2) already exist", () => {
  const exists = onDisk("a.pdf", "a (processed).pdf", "a (processed 2).pdf");
  assert.equal(nameOf(resolveOutputPath(folder, "a.pdf", exists)), "a (processed 3).pdf");
  // Names produced earlier in the batch count as taken too.
  const taken = [join(folder, "a (processed 3).pdf")];
  assert.equal(nameOf(resolveOutputPath(folder, "a.pdf", exists, { taken })), "a (processed 4).pdf");
  // A check that always says "exists" ends with an error, never an endless loop.
  assert.throws(() => resolveOutputPath(folder, "a.pdf", () => true), /no free output name/);
});

test("the processed suffix comes from the i18n dictionaries in pt, en and es", () => {
  const expected: Record<UiLang, string> = { pt: "processado", en: "processed", es: "procesado" };
  for (const lang of ["pt", "en", "es"] as const) {
    const word = translate(lang, "feat.batchProcessedSuffix");
    assert.equal(word, expected[lang]);
    const out = resolveOutputPath(folder, "contract.pdf", onDisk("contract.pdf"), { suffix: word });
    assert.equal(nameOf(out), `contract (${expected[lang]}).pdf`);
  }
  // A suffix that cannot be part of a file name falls back to the default word.
  for (const bad of ["", "   ", "a/b", "x:y", "a\u0001b", "x".repeat(41), undefined, 42]) {
    assert.equal(safeSuffix(bad), DEFAULT_SUFFIX, `suffix ${JSON.stringify(bad)} must fall back`);
  }
  assert.equal(safeSuffix("  procesado "), "procesado");
});
