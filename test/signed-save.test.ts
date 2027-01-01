// Saving a digitally signed PDF keeps its signatures valid (R2, FR6.2).
// node --test test/signed-save.test.ts

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PdfEngine } from "../src/engine/core.ts";
import { generateTestPfx } from "../src/engine/sign.ts";
import { COPY_ONLY_ACTIONS, isRewritingAction, REWRITING_ACTIONS } from "../src/shared/signature-policy.ts";
import { sample } from "./fixtures.ts";

const TMP = join(import.meta.dirname, "tmp");
const PFX_PASSWORD = "signed-save-test";
const pfx = generateTestPfx("Signed Save Tester", PFX_PASSWORD);

/** A freshly signed copy of `source` (default: a one-page sample). */
function signedPdf(source: Uint8Array = sample(1)): Uint8Array {
  const e = new PdfEngine();
  try {
    e.open(source, "to-sign");
    return e.signDigital({ pfxBytes: pfx, password: PFX_PASSWORD, reason: "Test" }).bytes;
  } finally {
    e.close();
  }
}

function startsWith(bytes: Uint8Array, prefix: Uint8Array): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if (bytes[i] !== prefix[i]) return false;
  return true;
}

/** Writes `bytes` to a temporary file under test/tmp, hands back its path, and removes it afterwards. */
function withTempFile(name: string, bytes: Uint8Array, fn: (path: string) => void): void {
  mkdirSync(TMP, { recursive: true });
  const path = join(TMP, name);
  writeFileSync(path, bytes);
  try {
    fn(path);
  } finally {
    rmSync(path, { force: true });
  }
}

test("R2 regression: saving a signed PDF with a new comment keeps every signature valid and appends the changes", () => {
  const signed = signedPdf();
  const e = new PdfEngine();
  try {
    e.open(signed, "signed");
    e.addAnnotation(0, { kind: "Text", at: [100, 100], contents: "Reviewed" });
    const saved = e.save();

    const sigs = new PdfEngine().verifySignatures(saved);
    assert.equal(sigs.length, 1, "the saved file still has its signature");
    for (const s of sigs) assert.equal(s.status, "valid", `signature ${s.fieldName} must stay valid: ${s.note}`);
    assert.ok(startsWith(saved, signed), "the saved file starts with the original signed bytes (changes appended)");
    assert.ok(saved.length > signed.length, "the new comment was appended after the signed bytes");
  } finally {
    e.close();
  }
});

test("R2 regression: an unchanged signed PDF saved and read back from disk is not reported as tampered", () => {
  const signed = signedPdf();
  const e = new PdfEngine();
  try {
    e.open(signed, "signed");
    const saved = e.save();
    withTempFile("signed-unchanged.pdf", saved, (path) => {
      const sigs = e.verifySignatures(new Uint8Array(readFileSync(path)));
      assert.equal(sigs.length, 1);
      assert.notEqual(sigs[0].status, "tampered", sigs[0].note);
      assert.equal(sigs[0].status, "valid", sigs[0].note);
    });
  } finally {
    e.close();
  }
});

test("a rewriting action on a signed PDF switches the next save to a full rewrite, then back to appending", () => {
  const signed = signedPdf(sample(2));
  const e = new PdfEngine();
  try {
    const opened = e.open(signed, "signed");
    assert.equal(opened.signed, true);
    assert.equal(e.hasSignatures(), true);
    assert.equal(e.saveMode(), "incremental");

    assert.throws(() => e.deletePages([0, 1]), /todas as páginas/, "deleting every page is refused");
    assert.equal(e.saveMode(), "incremental", "a rewriting action that fails changes nothing");

    const info = e.deletePages([1]);
    assert.equal(e.saveMode(), "rewrite");
    assert.equal(info.saveMode, "rewrite", "the document info reports the coming rewrite");

    const saved = e.save();
    assert.ok(!startsWith(saved, signed), "the file was rewritten, not appended to");
    assert.notEqual(new PdfEngine().verifySignatures(saved)[0]?.status, "valid", "the signature is knowingly broken");
    assert.equal(e.saveMode(), "incremental", "after the save, new changes are appended again");
  } finally {
    e.close();
  }
});

test("an unsigned PDF saves exactly as before, with the usual compacting options", () => {
  const change = (e: PdfEngine) => e.addAnnotation(0, { kind: "Text", at: [80, 80], contents: "Note" });
  const today = new PdfEngine();
  const e = new PdfEngine();
  try {
    today.open(sample(1), "plain");
    change(today);
    const expected = today.peekBytes(); // today's save: "garbage,compress,objstms"

    const opened = e.open(sample(1), "plain");
    assert.equal(opened.signed, false);
    assert.equal(e.hasSignatures(), false);
    assert.equal(e.saveMode(), "normal");
    assert.equal(change(e).saveMode, "normal");
    assert.deepEqual(e.save(), expected);
    assert.deepEqual(e.verifySignatures(), [], "an unsigned document has no signatures to report");
  } finally {
    today.close();
    e.close();
  }
});

test("every name in the rewriting-action list is a real engine method", () => {
  const proto = PdfEngine.prototype as unknown as Record<string, unknown>;
  assert.ok(REWRITING_ACTIONS.length > 0);
  for (const name of REWRITING_ACTIONS) {
    assert.equal(typeof proto[name], "function", `PdfEngine.${name} must exist`);
    assert.equal(isRewritingAction(name), true);
  }
  for (const name of COPY_ONLY_ACTIONS) assert.ok(REWRITING_ACTIONS.includes(name), `${name} is in the list`);
  for (const name of ["addAnnotation", "save", "info", "toString", ""]) assert.equal(isRewritingAction(name), false);
});

test("when this mupdf build cannot append, a signed PDF is always rewritten (fallback)", () => {
  const signed = signedPdf();
  const e = new PdfEngine({ incrementalProbe: () => false });
  try {
    e.open(signed, "signed");
    assert.equal(e.saveMode(), "rewrite");
    assert.equal(e.info().saveMode, "rewrite");
    e.addAnnotation(0, { kind: "Text", at: [100, 100], contents: "Reviewed" });
    assert.ok(!startsWith(e.save(), signed), "the fallback rewrites the file");
    assert.equal(e.saveMode(), "rewrite", "every save of the signed document stays a rewrite");

    e.open(sample(1), "plain");
    assert.equal(e.saveMode(), "normal", "unsigned documents are not affected by the fallback");
  } finally {
    e.close();
  }
});

test("signing an already signed PDF appends the new signature and keeps the first one valid", () => {
  const signedOnce = signedPdf();
  const e = new PdfEngine();
  try {
    e.open(signedOnce, "signed-once");
    e.addAnnotation(0, { kind: "Text", at: [100, 100], contents: "Approved" });
    const twice = e.signDigital({ pfxBytes: pfx, password: PFX_PASSWORD, reason: "Second" }).bytes;

    assert.ok(startsWith(twice, signedOnce), "the second signature is appended after the first signed bytes");
    const sigs = new PdfEngine().verifySignatures(twice);
    assert.equal(sigs.length, 2, "both signatures are in the file");
    for (const s of sigs) assert.equal(s.status, "valid", `signature ${s.fieldName} must be valid: ${s.note}`);
    assert.equal(
      sigs.filter((s) => s.coversWholeDocument).length,
      1,
      "only the latest signature covers the whole file",
    );
  } finally {
    e.close();
  }
});

test("signing a signed PDF after a rewriting action rewrites it, so the guard must warn first", () => {
  const signedOnce = signedPdf(sample(2));
  const e = new PdfEngine();
  try {
    e.open(signedOnce, "signed-once");
    e.deletePages([1]);
    assert.equal(e.saveMode(), "rewrite");
    const twice = e.signDigital({ pfxBytes: pfx, password: PFX_PASSWORD }).bytes;
    assert.ok(!startsWith(twice, signedOnce), "the file was rewritten before signing");
    const sigs = new PdfEngine().verifySignatures(twice);
    assert.equal(sigs.at(-1)?.status, "valid", "the new signature itself is valid");
  } finally {
    e.close();
  }
});

test("a signed PDF over the 15 MB snapshot limit verifies as valid without passing bytes", () => {
  const big = new PdfEngine();
  let signed: Uint8Array;
  try {
    big.open(sample(1), "big");
    big.addAttachment("padding.bin", new Uint8Array(randomBytes(15_500_000)));
    signed = signedPdf(big.save());
  } finally {
    big.close();
  }
  assert.ok(signed.length > 15_000_000, `the signed file is over 15 MB (${signed.length} bytes)`);

  const e = new PdfEngine();
  try {
    e.open(signed, "big-signed");
    e.addAnnotation(0, { kind: "Text", at: [100, 100], contents: "Unsaved change" });
    const sigs = e.verifySignatures();
    assert.equal(sigs.length, 1);
    assert.equal(sigs[0].status, "valid", sigs[0].note);
    assert.equal(sigs[0].coversWholeDocument, true, "it checked the bytes opened, not a re-serialised copy");
  } finally {
    e.close();
  }
});

for (const times of [1, 2]) {
  test(`regression: undo and redo across a save of a signed PDF (${times}x), then a save, keep the signature valid`, () => {
    const e = new PdfEngine();
    try {
      e.open(signedPdf(), "signed");
      e.addAnnotation(0, { kind: "Text", at: [100, 100], contents: "kept" });
      const first = e.save();
      for (let i = 0; i < times; i++) {
        e.undo();
        assert.equal(e.annotations(0).filter((a) => a.kind === "Text").length, 0);
        assert.equal(e.redo().saveMode, "incremental");
      }
      const again = e.save();
      assert.ok(startsWith(again, first), "what is on disk is kept");
      assert.deepEqual(
        new PdfEngine().verifySignatures(again).map((x) => x.status),
        ["valid"],
      );
      e.open(again, "check");
      assert.deepEqual(
        e
          .annotations(0)
          .filter((a) => a.kind === "Text")
          .map((a) => a.contents),
        ["kept"],
      );
    } finally {
      e.close();
    }
  });
}

test("regression: redo across a save, back to a document that has to be rewritten, still warns before the next save", () => {
  const e = new PdfEngine();
  try {
    e.open(signedPdf(sample(2)), "signed");
    e.addAnnotation(0, { kind: "Text", at: [100, 100], contents: "kept" });
    e.save();
    e.deletePages([1]);
    assert.equal(e.undo().pageCount, 2);
    assert.equal(e.saveMode(), "rewrite");
    assert.equal(e.undo().saveMode, "incremental", "back at the signed file, before the note");
    assert.equal(e.annotations(0).filter((a) => a.kind === "Text").length, 0);
    assert.equal(e.redo().saveMode, "rewrite", "what was put aside is a rewritten form");
    e.undo();
    assert.equal(e.redo().saveMode, "rewrite", "also the second time");
  } finally {
    e.close();
  }
});

test("M1: copy-only exportProtected and exportUnprotected keep an open signed PDF appendable", () => {
  const signed = signedPdf();
  const e = new PdfEngine();
  try {
    e.open(signed, "signed");
    assert.equal(e.saveMode(), "incremental");

    const copy = e.exportProtected({
      recipient: "External Reviewer",
      imageOnly: 150,
      permissions: { print: true, copy: false, edit: false, annotate: false },
    });
    assert.ok(copy.length > 0);
    assert.equal(e.saveMode(), "incremental", "open signed document stays incremental after copy-only exportProtected");

    const unprotected = e.exportUnprotected();
    assert.ok(unprotected.length > 0);
    assert.equal(e.saveMode(), "incremental", "open signed document stays incremental after exportUnprotected");

    e.addAnnotation(0, { kind: "Text", at: [90, 90], contents: "Still appendable" });
    const saved = e.save();
    assert.ok(startsWith(saved, signed), "subsequent save still appends to signed bytes");
    assert.deepEqual(
      new PdfEngine().verifySignatures(saved).map((s) => s.status),
      ["valid"],
    );
  } finally {
    e.close();
  }
});
