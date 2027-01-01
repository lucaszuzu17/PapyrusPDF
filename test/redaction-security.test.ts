// Permanent redaction security tests (H2): verify text, images, OCR layers, overlapping annotations,
// AcroForm widgets and prior incremental revisions are physically removed, while non-overlapping items survive.
// node --test test/redaction-security.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import { findPatternMatches, MAX_CUSTOM_REGEX_LENGTH } from "../src/engine/redact-patterns.ts";
import { generateTestPfx } from "../src/engine/sign.ts";
import { sample } from "./fixtures.ts";

/** Collects all dictionary text and decompressed stream text from every indirect object in a PDF. */
function dumpPdfObjects(bytes: Uint8Array): string {
  const doc = mupdf.Document.openDocument(bytes, "application/pdf").asPDF();
  assert.ok(doc, "valid PDF");
  try {
    const parts: string[] = [];
    const n = doc.countObjects();
    for (let i = 1; i < n; i++) {
      const obj = doc.newIndirect(i);
      parts.push(obj.resolve().toString());
      if (obj.isStream()) {
        try {
          parts.push(obj.readStream().asString());
        } catch {
          /* binary image stream */
        }
      }
    }
    return parts.join("\n");
  } finally {
    doc.destroy();
  }
}

test("H2: permanent redaction removes overlapping annotations and AcroForm widget values, preserving outside ones", () => {
  const e = new PdfEngine();
  let prepared: Uint8Array;
  try {
    e.open(sample(1), "form-and-annots");
    // Inside the redacted band [30, 30, 260, 240]
    e.addAnnotation(0, { kind: "Text", at: [50, 50], contents: "SECRET_STICKY_NOTE" });
    e.addAnnotation(0, { kind: "FreeText", rect: [40, 80, 220, 110], contents: "SECRET_FREETEXT" });
    e.addAnnotation(0, { kind: "Highlight", quads: [[40, 120, 220, 120, 40, 140, 220, 140]] });
    const hl = e.annotations(0).find((a) => a.kind === "Highlight");
    assert.ok(hl);
    e.setAnnotationContents(0, hl.id, "SECRET_HIGHLIGHT_COMMENT");
    e.createField({ page: 0, kind: "text", name: "secret_cpf", rect: [40, 150, 220, 180] });
    const secretField = e.fields(0).find((f) => f.name === "secret_cpf");
    assert.ok(secretField);
    e.setField(0, secretField.id, "SECRET_FIELD_VALUE_999");
    e.addLink(0, [40, 190, 220, 220], { uri: "https://secret.example.invalid/private" });

    // Outside the redacted band (y >= 400): must be preserved
    e.addAnnotation(0, { kind: "Text", at: [60, 450], contents: "PUBLIC_KEEP_NOTE" });
    e.createField({ page: 0, kind: "text", name: "public_field", rect: [60, 500, 240, 530] });
    const publicField = e.fields(0).find((f) => f.name === "public_field");
    assert.ok(publicField);
    e.setField(0, publicField.id, "PUBLIC_KEEP_VALUE");

    prepared = e.save();
  } finally {
    e.close();
  }

  // Reopen from saved bytes (realistic disk round-trip) and apply redaction over the secret band only.
  const e2 = new PdfEngine();
  try {
    e2.open(prepared, "reopened");
    e2.addAnnotation(0, { kind: "Redact", rect: [30, 30, 260, 240], overlayText: "REDACTED" });
    e2.applyAllRedactions();
    const redacted = e2.save();

    assert.equal(
      e2.annotations(0).some((a) => /SECRET_/.test(a.contents)),
      false,
      "no overlapping secret annotation remains",
    );
    assert.equal(
      e2.fields(0).some((f) => f.name === "secret_cpf" || f.value.includes("SECRET_FIELD")),
      false,
      "overlapping AcroForm widget is removed",
    );
    assert.equal(e2.links(0).length, 0, "overlapping link is removed");

    // Non-overlapping items must survive.
    assert.equal(
      e2.annotations(0).some((a) => a.contents === "PUBLIC_KEEP_NOTE"),
      true,
      "outside note preserved",
    );
    assert.equal(
      e2.fields(0).some((f) => f.name === "public_field" && f.value === "PUBLIC_KEEP_VALUE"),
      true,
      "outside form field preserved",
    );

    const dump = dumpPdfObjects(redacted);
    for (const secret of [
      "SECRET_STICKY_NOTE",
      "SECRET_FREETEXT",
      "SECRET_HIGHLIGHT_COMMENT",
      "SECRET_FIELD_VALUE_999",
      "secret.example.invalid",
    ]) {
      assert.equal(dump.includes(secret), false, `saved PDF objects must not contain ${secret}`);
    }
    assert.equal(dump.includes("PUBLIC_KEEP_NOTE"), true);
    assert.equal(dump.includes("PUBLIC_KEEP_VALUE"), true);
  } finally {
    e2.close();
  }
});

test("H2: redacting a scanned image with invisible OCR layer erases both image pixels and OCR text", async () => {
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 200, 100], false);
  pix.clear(240);
  const px = pix.getPixels();
  for (let y = 20; y < 80; y++) {
    for (let x = 40; x < 160; x++) {
      const o = (y * 200 + x) * 3;
      px[o] = 250;
      px[o + 1] = 10;
      px[o + 2] = 10;
    }
  }
  const imgPng = new Uint8Array(pix.asPNG());
  pix.destroy();

  const e = new PdfEngine();
  try {
    e.imagesToPdf([imgPng], { page: "image" }, "scanned");
    await e.ocrPage(
      0,
      async () => [{ text: "SECRET_OCR_TOKEN", bbox: [100, 80, 400, 200], confidence: 98 }],
      150,
      false,
    );
    const beforeText = e
      .pageText(0)
      .flatMap((b) => b.lines.map((l) => l.text))
      .join(" ");
    assert.ok(beforeText.includes("SECRET_OCR_TOKEN"));

    const pg = e.info().pages[0];
    e.addAnnotation(0, { kind: "Redact", rect: [0, 0, pg.width, pg.height] });
    e.applyAllRedactions();
    const saved = e.save();

    assert.deepEqual(e.pageText(0), [], "OCR text layer removed");
    const rendered = e.render(0, 1);
    let redPixels = 0;
    for (let i = 0; i < rendered.rgba.length; i += 4) {
      if (rendered.rgba[i] > 200 && rendered.rgba[i + 1] < 50 && rendered.rgba[i + 2] < 50) redPixels++;
    }
    assert.equal(redPixels, 0, "underlying image pixels permanently blacked out");
    assert.equal(dumpPdfObjects(saved).includes("SECRET_OCR_TOKEN"), false, "OCR token gone from PDF streams");
  } finally {
    e.close();
  }
});

test("H2: redacting a signed PDF forces full rewrite on save so prior incremental revision secrets are purged", () => {
  const pfx = generateTestPfx("Redaction Signer", "redact-pw");
  const e = new PdfEngine();
  let signed: Uint8Array;
  try {
    e.open(sample(1), "signed-secret");
    e.addAnnotation(0, { kind: "Text", at: [60, 60], contents: "INC_REV_SECRET_TOKEN" });
    e.createField({ page: 0, kind: "text", name: "signed_field", rect: [60, 100, 240, 130] });
    e.setField(0, e.fields(0)[0].id, "SIGNED_FIELD_SECRET");
    signed = e.signDigital({ pfxBytes: pfx, password: "redact-pw" }).bytes;
  } finally {
    e.close();
  }

  const e2 = new PdfEngine();
  try {
    e2.open(signed, "signed-secret");
    assert.equal(e2.saveMode(), "incremental");
    const pg = e2.info().pages[0];
    e2.addAnnotation(0, { kind: "Redact", rect: [0, 0, pg.width, pg.height] });
    e2.applyAllRedactions();
    assert.equal(e2.saveMode(), "rewrite", "redaction forces full rewrite instead of incremental append");
    const saved = e2.save();

    const rawLatin = Buffer.from(saved).toString("latin1");
    assert.equal(rawLatin.includes("INC_REV_SECRET_TOKEN"), false, "raw bytes do not retain old incremental revision");
    assert.equal(rawLatin.includes("SIGNED_FIELD_SECRET"), false, "raw bytes do not retain redacted form field");
    const dump = dumpPdfObjects(saved);
    assert.equal(dump.includes("INC_REV_SECRET_TOKEN"), false);
    assert.equal(dump.includes("SIGNED_FIELD_SECRET"), false);
  } finally {
    e2.close();
  }
});

test("ReDoS guard rejects oversized or nested-quantifier custom regexes in smart redaction", () => {
  assert.throws(
    () => findPatternMatches([], { patterns: [], customQuery: "(a+)+$", isRegex: true }, "en"),
    /Invalid regular expression/,
  );
  assert.throws(
    () =>
      findPatternMatches(
        [],
        { patterns: [], customQuery: "a".repeat(MAX_CUSTOM_REGEX_LENGTH + 1), isRegex: true },
        "en",
      ),
    /Invalid regular expression/,
  );
  // Plain non-regex search and normal safe regex remain accepted.
  assert.deepEqual(findPatternMatches([], { patterns: [], customQuery: "a".repeat(300), isRegex: false }, "en"), []);
  assert.deepEqual(findPatternMatches([], { patterns: [], customQuery: "CASE-\\d{4,8}", isRegex: true }, "en"), []);
});
