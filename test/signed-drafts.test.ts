// Reading a signed PDF's bytes (auto-save drafts, exports, audits) never makes the next save lose a change,
// and a draft of a signed PDF keeps its signatures (ADR-006, ADR-007).
// node --test test/signed-drafts.test.ts
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import { generateTestPfx } from "../src/engine/sign.ts";
import { sample } from "./fixtures.ts";

const PASSWORD = "signed-drafts-test";
const pfx = generateTestPfx("Signed Drafts Tester", PASSWORD);

function signedPdf(source: Uint8Array = sample(2)): Uint8Array {
  const e = new PdfEngine();
  e.open(source, "to-sign");
  const { bytes } = e.signDigital({ pfxBytes: pfx, password: PASSWORD, reason: "Test" });
  e.close();
  return bytes;
}

const note = (e: PdfEngine, contents: string) => e.addAnnotation(0, { kind: "Text", at: [100, 100], contents });

/** What a file holds: the state of its signatures, and its notes. */
function read(bytes: Uint8Array, password = ""): { signatures: string[]; notes: string[] } {
  const e = new PdfEngine();
  e.open(bytes, "check", password);
  const notes = e
    .annotations(0)
    .filter((a) => a.kind === "Text")
    .map((a) => a.contents);
  const signatures = e.verifySignatures(bytes).map((s) => s.status);
  e.close();
  return { signatures, notes };
}

/** Opens a signed document, runs `fn` on it and closes it. */
function withSigned<T>(fn: (e: PdfEngine) => T, bytes = signedPdf()): T {
  const e = new PdfEngine();
  try {
    e.open(bytes, "signed");
    return fn(e);
  } finally {
    e.close();
  }
}

const reads: Record<string, (e: PdfEngine) => unknown> = {
  "an auto-save draft": (e) => e.draftBytes(),
  "the document's bytes": (e) => e.peekBytes(),
  "a compressed copy": (e) => e.exportCompressed("light"),
  "a space audit": (e) => e.auditSpace(),
  "a signed copy": (e) => e.signDigital({ pfxBytes: pfx, password: PASSWORD }),
};
for (const [name, readBytes] of Object.entries(reads)) {
  test(`regression: ${name} between a change and the save does not lose the change`, () => {
    withSigned((e) => {
      note(e, "first");
      readBytes(e);
      const once = e.save();
      assert.deepEqual(read(once), { signatures: ["valid"], notes: ["first"] });

      note(e, "second");
      readBytes(e);
      note(e, "third");
      readBytes(e);
      assert.deepEqual(read(e.save()), { signatures: ["valid"], notes: ["first", "second", "third"] });
    });
  });
}

test("reading the bytes keeps undo and redo, and the save has what is on the screen", () => {
  withSigned((e) => {
    note(e, "kept");
    note(e, "undone");
    e.draftBytes();
    assert.equal(e.undo().canRedo, true);
    e.draftBytes();
    assert.deepEqual(read(e.save()), { signatures: ["valid"], notes: ["kept"] });
  });
});

test("a draft of a signed PDF keeps the signatures valid, and so does saving it after it is restored", () => {
  const draft = withSigned((e) => {
    note(e, "in the draft");
    return e.draftBytes();
  });
  assert.deepEqual(read(draft), { signatures: ["valid"], notes: ["in the draft"] });
  withSigned((e) => {
    assert.equal(e.markModified().saveMode, "incremental");
    note(e, "after the restore");
    assert.deepEqual(read(e.save()), { signatures: ["valid"], notes: ["in the draft", "after the restore"] });
  }, draft);
});

test("text, images, fields, attachments, pages, bookmarks and the title added to a signed PDF are all in the saved file", () => {
  const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 8, 8], false);
  pixmap.clear(90);
  const png = pixmap.asPNG();
  withSigned((e) => {
    e.addWatermark({ text: "DRAFT" });
    e.draftBytes();
    e.addImageToPage(0, [50, 50, 90, 90], png);
    e.createField({ page: 0, kind: "text", name: "city", rect: [50, 300, 200, 320] });
    e.addAttachment("data.bin", new Uint8Array(5000).fill(7));
    e.draftBytes();
    e.insertBlankPage(2);
    e.setOutline([{ title: "Ação", page: 1, children: [] } as never]);
    e.draftBytes();
    const out = e.save();

    const c = new PdfEngine();
    const info = c.open(out, "check");
    assert.deepEqual(
      c.verifySignatures(out).map((s) => s.status),
      ["valid"],
    );
    assert.equal(info.pageCount, 3);
    assert.deepEqual(
      info.outline.map((o) => o.title),
      ["Ação"],
    );
    assert.ok(c.fields(0).some((f) => f.name === "city"));
    const [file] = c.attachments();
    assert.equal(file.filename, "data.bin");
    assert.deepEqual(c.getAttachmentData(file.key), new Uint8Array(5000).fill(7));
    assert.equal(c.removeWatermarks().removed > 0, true, "the watermark is there");
    c.close();
  });
});

test("a password-protected signed PDF keeps its changes and its password", () => {
  const protectedPdf = (() => {
    const e = new PdfEngine();
    e.open(sample(1), "plain");
    const bytes = e.exportProtected({
      userPassword: "open-me",
      permissions: { print: true, copy: true, edit: true, annotate: true },
    });
    e.close();
    return bytes;
  })();
  // A signature cannot be made valid on a protected file yet (idea R12): what counts here is the changes.
  const e = new PdfEngine();
  e.open(protectedPdf, "protected", "open-me");
  const signed = e.signDigital({ pfxBytes: pfx, password: PASSWORD }).bytes;
  e.close();
  const s = new PdfEngine();
  s.open(signed, "signed", "open-me");
  assert.equal(s.hasSignatures(), true);
  note(s, "sigilo é ok");
  s.draftBytes();
  const out = s.save();
  s.close();
  assert.throws(() => read(out, "wrong"));
  assert.deepEqual(read(out, "open-me").notes, ["sigilo é ok"]);
});

test("when the changes cannot be copied, the next save rewrites the file with a warning and loses nothing", () => {
  withSigned((e) => {
    note(e, "kept");
    // a base that is not the document's own: the copy made from it cannot match
    (e as unknown as { ctx: { appendBase: Uint8Array } }).ctx.appendBase = new Uint8Array([1, 2, 3]);
    e.draftBytes();
    assert.equal(e.saveMode(), "rewrite", "so the app warns before saving");
    assert.deepEqual(read(e.save()).notes, ["kept"]);
  });
});

test("regression: a signed file over 16 MB is not reported as changed, whatever its exact size", () => {
  // Two sizes, one byte apart: a position that does not fit a 32-bit float is odd in one of them.
  for (const size of [17_000_000, 17_000_001]) {
    const e = new PdfEngine();
    e.open(sample(1), "big");
    e.addAttachment("padding.bin", new Uint8Array(randomBytes(size)));
    const big = e.save();
    e.close();
    assert.deepEqual(read(signedPdf(big)).signatures, ["valid"], `${size} bytes`);
  }
});

test("an unsigned document's draft is its bytes, as before", () => {
  const e = new PdfEngine();
  const same = new PdfEngine();
  for (const x of [e, same]) {
    x.open(sample(1), "plain");
    note(x, "note");
  }
  assert.deepEqual(e.draftBytes(), same.peekBytes());
  e.close();
  same.close();
});

test("writeRecoveryDraftToFile matches draftBytes byte-for-byte on signed and unsigned PDFs", async (t) => {
  const { existsSync, mkdirSync, readFileSync, rmSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { writeRecoveryDraftToFile } = await import("../src/engine/topics/save.ts");
  const dir = join(import.meta.dirname, "tmp", `signed-direct-${process.pid}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // Signed incremental PDF: direct file write matches draftBytes() and preserves valid signatures.
  withSigned((e) => {
    note(e, "direct-signed");
    const expected = e.draftBytes();
    const outPath = join(dir, "signed.pdf.tmp");
    const res = writeRecoveryDraftToFile((e as unknown as { ctx: never }).ctx, outPath);
    assert.equal(res.status, "saved");
    assert.equal(res.bytes, expected.length);
    const written = new Uint8Array(readFileSync(outPath));
    assert.deepEqual(written, expected);
    assert.deepEqual(read(written), { signatures: ["valid"], notes: ["direct-signed"] });
  });

  // Unsigned PDF: compare two identically edited engines (saveToBuffer with objstms bumps ObjStm numbers on repeat).
  const u1 = new PdfEngine();
  const u2 = new PdfEngine();
  t.after(() => {
    u1.close();
    u2.close();
  });
  for (const x of [u1, u2]) {
    x.open(sample(1), "plain");
    note(x, "direct-unsigned");
  }
  const expectedU = u1.draftBytes();
  const outU = join(dir, "unsigned.pdf.tmp");
  const resU = writeRecoveryDraftToFile((u2 as unknown as { ctx: never }).ctx, outU);
  assert.equal(resU.status, "saved");
  assert.deepEqual(new Uint8Array(readFileSync(outU)), expectedU);

  const outBig = join(dir, "too-big.pdf.tmp");
  const resBig = writeRecoveryDraftToFile((u2 as unknown as { ctx: never }).ctx, outBig, 10);
  assert.equal(resBig.status, "too-large");
  assert.ok(resBig.bytes > 10);
  assert.equal(existsSync(outBig), false);
});
