// Tests of the neural OCR engine (Option A: PaddleOCR PP-OCRv4/v5 ONNX) +
// advanced preprocessing (Option B: local shadow removal + 0°/90°/180°/270° auto-orientation).
// node --test test/ocr-neural.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PdfEngine, mupdf } from "../src/engine/core.ts";
import { createRecognizer } from "../src/engine/ocr-node.ts";
import { isPaddleAvailable, resolvePaddleModels } from "../src/engine/ocr-paddle.ts";
import { rotatePixels90, type QuarterTurn } from "../src/engine/ocr-prep.ts";

const pageTextFlat = (e: PdfEngine, p = 0) =>
  e
    .pageText(p)
    .flatMap((b) => b.lines.map((l) => l.text))
    .join(" ");

function winAnsiHex(text: string): string {
  let hex = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const b = cp === 0x2014 ? 0x97 : cp <= 0xff ? cp : 0x3f;
    hex += b.toString(16).padStart(2, "0");
  }
  return hex;
}

/** Renders lines of text in an RGB Pixmap and returns buffer + dimensions. */
function renderLinesRgb(
  lines: { text: string; x: number; y: number; size: number }[],
  dpi = 200,
): { pixels: Uint8Array; w: number; h: number } {
  const doc = new mupdf.PDFDocument();
  const f = doc.newDictionary();
  f.put("Type", doc.newName("Font"));
  f.put("Subtype", doc.newName("Type1"));
  f.put("BaseFont", doc.newName("Helvetica"));
  f.put("Encoding", doc.newName("WinAnsiEncoding"));
  const res = doc.newDictionary();
  const fd = doc.newDictionary();
  fd.put("F1", doc.addObject(f));
  res.put("Font", fd);
  const ops = lines.map((l) => `BT /F1 ${l.size} Tf ${l.x} ${l.y} Td <${winAnsiHex(l.text)}> Tj ET`).join("\n");
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, ops));
  const p = doc.loadPage(0);
  const pix = p.toPixmap(mupdf.Matrix.scale(dpi / 72, dpi / 72), mupdf.ColorSpace.DeviceRGB, false, true);
  const out = { pixels: new Uint8Array(pix.getPixels()), w: pix.getWidth(), h: pix.getHeight() };
  pix.destroy();
  p.destroy();
  doc.destroy();
  return out;
}

function rgbToJpeg(pixels: Uint8Array, w: number, h: number): Uint8Array {
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false);
  pix.getPixels().set(pixels);
  const jpg = new Uint8Array(pix.asJPEG(88));
  pix.destroy();
  return jpg;
}

test("the OCR models may be in another folder, named by the new variable or by the old one", (t) => {
  const root = join(import.meta.dirname, "tmp", `models-${process.pid}`);
  const folder = (name: string) => {
    const dir = join(root, name);
    mkdirSync(dir, { recursive: true });
    for (const file of ["det.onnx", "rec_latin.onnx", "dict_latin.txt"]) writeFileSync(join(dir, file), "");
    return dir;
  };
  const before = { ...process.env };
  t.after(() => {
    process.env = before;
    rmSync(root, { recursive: true, force: true });
  });
  delete process.env.PAPYRUS_OCR_MODELS;
  delete process.env.PAPIRO_OCR_MODELS;
  const own = resolvePaddleModels()?.dir;
  process.env.PAPIRO_OCR_MODELS = folder("old");
  assert.equal(resolvePaddleModels()?.dir, join(root, "old"), "the old name still works");
  process.env.PAPYRUS_OCR_MODELS = folder("new");
  assert.equal(resolvePaddleModels()?.dir, join(root, "new"), "the new name comes first");
  process.env.PAPYRUS_OCR_MODELS = join(root, "missing");
  assert.equal(resolvePaddleModels()?.dir, join(root, "old"), "a folder without the models is passed over");
  delete process.env.PAPYRUS_OCR_MODELS;
  process.env.PAPIRO_OCR_MODELS = join(root, "missing");
  assert.equal(resolvePaddleModels()?.dir, own);
});

test("neural PaddleOCR (PP-OCRv5 Latin) recognises PT/EN/ES with accents and a multi-column table", async () => {
  assert.equal(isPaddleAvailable(), true, "ONNX models present in models/ocr");
  const img = renderLinesRgb(
    [
      { text: "Ação rápida: documentação e aprovação", x: 60, y: 740, size: 15 },
      { text: "Información oficial de España y México", x: 60, y: 710, size: 15 },
      { text: "Invoice #4821 - Total: $1,250.00", x: 60, y: 680, size: 15 },
      { text: "Produto", x: 60, y: 620, size: 13 },
      { text: "Qtd", x: 260, y: 620, size: 13 },
      { text: "Valor", x: 360, y: 620, size: 13 },
      { text: "Licença Offline", x: 60, y: 595, size: 13 },
      { text: "2", x: 260, y: 595, size: 13 },
      { text: "R$ 6.450,90", x: 360, y: 595, size: 13 },
    ],
    220,
  );

  const e = new PdfEngine();
  e.imagesToPdf([rgbToJpeg(img.pixels, img.w, img.h)], { page: "A4" }, "multilang");
  assert.equal(e.needsOcr(0), true);

  const rec = await createRecognizer(join(tmpdir(), "papyrus-neural-test"), "por", "neural");
  assert.equal(rec.engineKind, "paddle");
  try {
    const r = await e.ocrPage(0, rec.recognize, 240, true);
    assert.ok(r.words >= 18, `expected >= 18 words, got ${r.words}`);
    assert.equal(r.orientedDeg, 0);
    const txt = pageTextFlat(e, 0);
    assert.match(txt, /Ação/);
    assert.match(txt, /documentação/);
    assert.match(txt, /España/);
    assert.match(txt, /\$1,250\.00/);
    assert.match(txt, /Licença/);
    assert.match(txt, /6\.450,90/);
    assert.ok(e.search("documentação").length >= 1, "the search finds an accented word");
  } finally {
    await rec.dispose();
  }
});

test("local shadow removal corrects a photo with a strong shadow gradient (65% dark) + neural OCR", async () => {
  const img = renderLinesRgb(
    [
      { text: "LAUDO DE INSPECAO TECNICA 2026", x: 60, y: 720, size: 16 },
      { text: "Aprovado sem ressalvas pela engenharia de Campinas", x: 60, y: 680, size: 14 },
      { text: "Protocolo definitivo: BR-90451-SP", x: 60, y: 645, size: 14 },
    ],
    200,
  );

  // Applies a strong progressive shadow on the right half (light 100% → shadow 35%)
  const shadowed = new Uint8Array(img.pixels.length);
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const f = 1.0 - 0.65 * (x / img.w);
      const i = (y * img.w + x) * 3;
      shadowed[i] = Math.round(img.pixels[i] * f);
      shadowed[i + 1] = Math.round(img.pixels[i + 1] * f);
      shadowed[i + 2] = Math.round(img.pixels[i + 2] * f);
    }
  }

  const e = new PdfEngine();
  e.imagesToPdf([rgbToJpeg(shadowed, img.w, img.h)], { page: "A4" }, "sombra");
  const rec = await createRecognizer(join(tmpdir(), "papyrus-neural-test"), "por", "neural");
  try {
    const r = await e.ocrPage(0, rec.recognize, 240, true);
    assert.equal(r.shadowRemoved, true, "switched on the local shadow removal");
    assert.equal(r.enhanced, true);
    const txt = pageTextFlat(e, 0);
    assert.match(txt, /Campinas/);
    assert.match(txt, /BR-90451-SP/);
  } finally {
    await rec.dispose();
  }
});

test("neural auto-orientation (180° and 270°) straightens an upside-down scanned page and Ctrl+Z undoes it all", async () => {
  const img = renderLinesRgb(
    [
      { text: "CONTRATO SOCIAL CONSOLIDADO", x: 60, y: 740, size: 17 },
      { text: "Clausula Primeira: Da denominacao e sede da empresa", x: 60, y: 700, size: 14 },
      { text: "Clausula Segunda: Do objeto social e prazo indeterminado", x: 60, y: 665, size: 14 },
      { text: "Assinado em Sao Paulo aos quinze dias de novembro de 2026", x: 60, y: 630, size: 14 },
    ],
    200,
  );

  const rec = await createRecognizer(join(tmpdir(), "papyrus-neural-test"), "por", "neural");
  try {
    for (const badRot of [180, 270] as QuarterTurn[]) {
      const rot = rotatePixels90(img.pixels, img.w, img.h, 3, badRot);
      const e = new PdfEngine();
      e.imagesToPdf([rgbToJpeg(rot.pixels, rot.width, rot.height)], { page: "A4" }, `rot_${badRot}`);
      const origRot = e.pageRotation(0);

      const r = await e.ocrPage(0, rec.recognize, 220, true);
      const expectedFix = ((360 - badRot) % 360) as QuarterTurn;
      assert.equal(r.orientedDeg, expectedFix, `a page turned ${badRot}° must be corrected by ${expectedFix}°`);
      assert.equal(e.pageRotation(0), (origRot + expectedFix) % 360, "PDF rotated to stand upright");
      const txt = pageTextFlat(e, 0);
      assert.match(txt, /CONTRATO/);
      assert.match(txt, /Clausula/);

      // A single Ctrl+Z undoes both the rotation and the OCR text
      e.undo();
      assert.equal(e.pageRotation(0), origRot, "Ctrl+Z restores the original rotation");
      assert.equal(e.needsOcr(0), true, "Ctrl+Z removes the OCR text layer");
    }
  } finally {
    await rec.dispose();
  }
});
