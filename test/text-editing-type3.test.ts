// Text editing: Type 3 fonts without a Unicode map, and scanned pages.
// node --test test/text-editing-type3.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import { findSystemFont } from "../src/main/system-fonts.ts";

/** Synthetic PDF with a Type 3 font without /ToUnicode, inverted /FontBBox [0 0 1 -1] and empty spacers (.notdef). */
function syntheticType3Pdf(): Uint8Array {
  const doc = new mupdf.PDFDocument();
  const cp = doc.newDictionary();
  // empty .notdef (invisible spacer, exactly as iText makes it in PDF/A files)
  cp.put(".notdef", doc.addStream("1 0 -10 -10 10 10 d1\n0.01 0 0 0.01 0 0 cm\n", {}));
  // Simple vector glyphs in /1 (H), /2 (I), /3 (O), /4 (L), /5 (A) above the baseline (y: 0..72)
  // /1 = H
  cp.put(
    "1",
    doc.addStream("1 0 -10 -10 10 10 d1\n0.01 0 0 0.01 0 0 cm\n8 0 12 72 re 50 0 12 72 re 8 30 54 12 re f\n", {}),
  );
  // /2 = I
  cp.put("2", doc.addStream("1 0 -10 -10 10 10 d1\n0.01 0 0 0.01 0 0 cm\n10 0 12 72 re f\n", {}));
  // /3 = O (rectangular frame)
  cp.put(
    "3",
    doc.addStream(
      "1 0 -10 -10 10 10 d1\n0.01 0 0 0.01 0 0 cm\n8 0 12 72 re 48 0 12 72 re 8 0 52 12 re 8 60 52 12 re f\n",
      {},
    ),
  );
  // /4 = L
  cp.put("4", doc.addStream("1 0 -10 -10 10 10 d1\n0.01 0 0 0.01 0 0 cm\n8 0 12 72 re 8 0 46 12 re f\n", {}));
  // /5 = A
  cp.put(
    "5",
    doc.addStream(
      "1 0 -10 -10 10 10 d1\n0.01 0 0 0.01 0 0 cm\n6 0 m 28 72 l 40 72 l 62 0 l 50 0 l 44 20 l 24 20 l 18 0 l f\n",
      {},
    ),
  );

  const diff = doc.newArray();
  diff.push(0);
  diff.push(doc.newName(".notdef"));
  diff.push(doc.newName("1"));
  diff.push(doc.newName("2"));
  diff.push(doc.newName("3"));
  diff.push(doc.newName("4"));
  diff.push(doc.newName("5"));
  const enc = doc.newDictionary();
  enc.put("Type", doc.newName("Encoding"));
  enc.put("Differences", diff);

  const bbox = doc.newArray();
  bbox.push(0);
  bbox.push(0);
  bbox.push(1);
  bbox.push(-1); // inverted on purpose!
  const fm = doc.newArray();
  fm.push(1);
  fm.push(0);
  fm.push(0);
  fm.push(1);
  fm.push(0);
  fm.push(0);
  const widths = doc.newArray();
  for (let i = 0; i <= 5; i++) widths.push(1);

  const font = doc.newDictionary();
  font.put("Type", doc.newName("Font"));
  font.put("Subtype", doc.newName("Type3"));
  font.put("FontBBox", bbox);
  font.put("FontMatrix", fm);
  font.put("CharProcs", cp);
  font.put("Encoding", doc.addObject(enc));
  font.put("FirstChar", 0);
  font.put("LastChar", 5);
  font.put("Widths", widths);

  const fref = doc.addObject(font);
  const res = doc.newDictionary();
  const fonts = doc.newDictionary();
  fonts.put("R11", fref);
  res.put("Font", fonts);

  // Line 1: empty spacer (.notdef) at y=750; Line 2: "OLA" in 6pt (y=740); Line 3: "HOLA" in 10pt (y=726)
  const ops = [
    "BT",
    "/R11 12 Tf 1 0 0 1 40 750 Tm <00> Tj",
    "/R11 6 Tf 1 0 0 1 45 740 Tm [<03>300<04>300<05>] TJ",
    "/R11 10 Tf 1 0 0 1 45 726 Tm [<01>250<03>250<04>250<05>] TJ",
    "/R11 12 Tf 1 0 0 1 40 710 Tm <00> Tj",
    "ET",
  ].join("\n");
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, ops));
  const out = new Uint8Array(doc.saveToBuffer("garbage,compress").asUint8Array());
  doc.destroy();
  return out;
}

test("Type 3 without /ToUnicode and with an inverted /FontBBox: repairs boxes, removes empty spacers, recovers text and edits", async () => {
  const pdf = syntheticType3Pdf();
  const e = new PdfEngine({ fonts: findSystemFont });
  e.open(pdf, "type3-test");

  // Detects a Type 3 font without /ToUnicode without marking the document as changed
  assert.equal(e.info().dirty, false);
  assert.equal(e.hasUnmappedType3(0), true);

  // Even before the OCR, the inverted /FontBBox was repaired: the box's y is ABOVE the baseline (origin[1])
  // and the empty .notdef spacers were dropped, splitting the 6pt label from the 10pt value into 2 blocks.
  const rawBlocks = e.pageText(0);
  assert.equal(rawBlocks.length, 2, `expected 2 separate blocks (6pt and 10pt), got ${rawBlocks.length}`);
  for (const b of rawBlocks) {
    const l = b.lines[0];
    assert.ok(l.bbox[1] < l.origin[1], `the top of the box (${l.bbox[1]}) must be above the baseline (${l.origin[1]})`);
    assert.ok(
      l.bbox[3] <= l.origin[1] + 1,
      `the bottom of the box (${l.bbox[3]}) must not be shifted below the baseline (${l.origin[1]})`,
    );
  }

  // Simulates the recogniser returning the 2 lines on the synthetic sheet (18pt, lineGap=32, marginY=36, dpi=200)
  const dpiScale = 200 / 72;
  const mockRec = async () => [
    {
      text: "OLA",
      bbox: [35 * dpiScale, (36 + 32 - 14) * dpiScale, 90 * dpiScale, (36 + 32 + 2) * dpiScale] as [
        number,
        number,
        number,
        number,
      ],
      confidence: 95,
    },
    {
      text: "HOLA",
      bbox: [35 * dpiScale, (36 + 64 - 14) * dpiScale, 110 * dpiScale, (36 + 64 + 2) * dpiScale] as [
        number,
        number,
        number,
        number,
      ],
      confidence: 95,
    },
  ];
  const recovered = await e.recoverType3(mockRec, 0);
  assert.equal(recovered, 1);
  assert.equal(e.hasUnmappedType3(0), false);
  assert.equal(e.info().dirty, false, "recovering text must not mark the document as changed");

  const blocks = e.pageText(0);
  assert.equal(blocks.map((b) => b.lines[0].text).join(" | "), "OLA | HOLA");
  assert.equal(e.search("HOLA").length, 1);
  assert.match(e.exportText(), /HOLA/);

  // Editing the "HOLA" block replaces the Type 3 text cleanly and keeps the cache after saving
  const target = blocks[1];
  const l0 = target.lines[0];
  const r = e.editText({
    page: 0,
    area: target.bbox,
    areas: [l0.bbox],
    text: "EDITADO",
    origin: l0.origin,
    size: l0.size,
    color: l0.color,
    font: l0.font,
  });
  assert.equal(r.fonts.substituted, 0);
  e.save();
  assert.equal(e.hasUnmappedType3(0), false, "the cache by signature must survive saving");
  const after = e.pageText(0).flatMap((b) => b.lines.map((l) => l.text));
  assert.ok(after.includes("OLA"), `the neighbouring block must stay intact: ${after}`);
  assert.ok(after.includes("EDITADO"), `the edited text must appear: ${after}`);
  assert.ok(!after.includes("HOLA"), `the original text must have been removed: ${after}`);
  e.close();
});

test("editing and erasing text in a scanned PDF (image + OCR with a font with no FontDescriptor) covers the old pixels", async () => {
  // Makes a 100% rasterised PDF (image with black text on a white background), like scanned bills
  const src = new mupdf.PDFDocument();
  const baseFont = src.addSimpleFont(new mupdf.Font("Helvetica"));
  const res = src.newDictionary();
  const fd = src.newDictionary();
  fd.put("F0", baseFont);
  res.put("Font", fd);
  src.insertPage(-1, src.addPage([0, 0, 400, 120], 0, res, "BT /F0 18 Tf 0 0 0 rg 40 70 Td (CONTA 12345) Tj ET"));
  const pix = src.loadPage(0).toPixmap(mupdf.Matrix.scale(2, 2), mupdf.ColorSpace.DeviceRGB, false, true);
  const png = new Uint8Array(pix.asPNG());
  pix.destroy();

  const e = new PdfEngine();
  e.imagesToPdf([png], { page: "image" }, "scanned");
  assert.equal(e.pageText(0).length, 0, "a rasterised PDF starts with no vector text");

  // Simulates OCR by adding an invisible 3 Tr layer over the image (uses a Base-14 font with no /FontDescriptor)
  await e.ocrPage(
    0,
    async () => [
      { text: "CONTA", bbox: [38 * (300 / 72), 30 * (300 / 72), 115 * (300 / 72), 54 * (300 / 72)], confidence: 98 },
      { text: "12345", bbox: [120 * (300 / 72), 30 * (300 / 72), 185 * (300 / 72), 54 * (300 / 72)], confidence: 98 },
    ],
    300,
    false,
  );

  const blocks = e.pageText(0);
  assert.ok(blocks.length >= 1, "OCR made an editable block");
  const b = blocks[0];
  const l = b.lines[0];

  // 1) Erase it all: must not break in simpleWidths and must clean the black pixels of the image!
  e.editText({
    page: 0,
    area: b.bbox,
    areas: b.lines.map((x) => x.bbox),
    text: "",
    origin: l.origin,
    size: l.size,
    color: l.color,
    font: l.font,
    erase: true,
  });
  const afterErase = e.render(0, 1);
  let darkInside = 0;
  const x0 = Math.max(0, Math.floor(b.bbox[0])),
    y0 = Math.max(0, Math.floor(b.bbox[1]));
  const x1 = Math.min(afterErase.width, Math.ceil(b.bbox[2])),
    y1 = Math.min(afterErase.height, Math.ceil(b.bbox[3]));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const o = (y * afterErase.width + x) * 4;
      if (afterErase.rgba[o] < 200 || afterErase.rgba[o + 1] < 200 || afterErase.rgba[o + 2] < 200) darkInside++;
    }
  }
  assert.equal(darkInside, 0, `old pixels of the image should be covered (${darkInside} left)`);

  // 2) Undo (Ctrl+Z) brings back the original pixels of the image and the OCR block
  e.undo();
  const afterUndo = e
    .pageText(0)
    .flatMap((x) => x.lines.map((y) => y.text))
    .join(" ");
  assert.match(afterUndo, /CONTA.*12345/);

  // 3) Writing again with new text writes visible vector text
  e.editText({
    page: 0,
    area: b.bbox,
    areas: b.lines.map((x) => x.bbox),
    text: "CONTA 99999",
    origin: l.origin,
    size: l.size,
    color: l.color,
    font: l.font,
    erase: true,
  });
  const afterRewrite = e
    .pageText(0)
    .flatMap((x) => x.lines.map((y) => y.text))
    .join(" ");
  assert.ok(afterRewrite.includes("CONTA 99999"), `the new text must persist: ${afterRewrite}`);
  e.close();
});
