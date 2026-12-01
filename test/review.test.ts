// Regressions of the defects found in the review of version 0.2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PdfEngine, mupdf, openStates } from "../src/engine/core.ts";

function samplePdf(pages = 2, options = ""): Uint8Array {
  const buf = new mupdf.Buffer();
  const w = new mupdf.DocumentWriter(buf, "pdf", options);
  const helv = new mupdf.Font("Helvetica");
  for (let p = 0; p < pages; p++) {
    const dev = w.beginPage([0, 0, 595, 842]);
    const t = new mupdf.Text();
    t.showString(helv, [16, 0, 0, -16, 72, 120], `Texto da folha ${p + 1}`);
    dev.fillText(t, mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, [0, 0, 0], 1);
    w.endPage();
  }
  w.close();
  return new Uint8Array(buf.asUint8Array());
}

/** Image with the left half red and the right half blue. */
function redBlue(w = 200, h = 50): Uint8Array {
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false);
  const px = pix.getPixels();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      px[i] = x < w / 2 ? 255 : 0;
      px[i + 1] = 0;
      px[i + 2] = x < w / 2 ? 0 : 255;
    }
  const png = new Uint8Array(pix.asPNG());
  pix.destroy();
  return png;
}

const lines = (e: PdfEngine, i: number) => e.pageText(i).flatMap((b) => b.lines);
const reopened = (e: PdfEngine) => {
  const r = new PdfEngine();
  r.open(e.save());
  return r;
};
/** Mean colour of a rectangle of the page (in points). */
function avg(e: PdfEngine, page: number, r: [number, number, number, number]): [number, number, number] {
  const img = e.render(page, 1);
  let R = 0,
    G = 0,
    B = 0,
    n = 0;
  for (let y = Math.floor(r[1]); y < r[3]; y++)
    for (let x = Math.floor(r[0]); x < r[2]; x++) {
      const i = (y * img.width + x) * 4;
      R += img.rgba[i];
      G += img.rgba[i + 1];
      B += img.rgba[i + 2];
      n++;
    }
  return [R / n, G / n, B / n];
}
const nonWhite = (e: PdfEngine, page: number) => {
  const img = e.render(page, 0.5);
  let n = 0;
  for (let i = 0; i < img.rgba.length; i += 4)
    if (img.rgba[i] < 245 || img.rgba[i + 1] < 245 || img.rgba[i + 2] < 245) n++;
  return n;
};

test("undoing and repeating a header/watermark leaves no orphan font or transparency", () => {
  const e = new PdfEngine();
  e.open(samplePdf(1));
  e.addWatermark({ text: "RASCUNHO", color: [0, 0, 0], opacity: 0.18 });
  e.undo();
  e.addWatermark({ text: "RASCUNHO", color: [0, 0, 0], opacity: 0.18 });
  e.addHeaderFooter({ items: [{ pos: "bc", text: "Rodapé" }] });
  e.undo();
  e.addHeaderFooter({ items: [{ pos: "bc", text: "Rodapé" }] });
  for (const d of [e, reopened(e)]) {
    const foot = lines(d, 0).find((l) => /Rodapé/.test(l.text))!;
    assert.match(foot.font, /Helvetica|NimbusSans/, `footer font: “${foot.font}”`);
    const img = d.render(0, 0.5);
    let darkest = 255;
    // outside the black line of text: the mark is still transparent (light)
    for (let y = Math.floor(img.height * 0.3); y < img.height * 0.7; y++)
      for (let x = 0; x < img.width; x++) {
        darkest = Math.min(darkest, img.rgba[(y * img.width + x) * 4]);
      }
    assert.ok(darkest > 180, `the watermark became opaque: ${darkest}`);
    assert.equal(d.search("RASCUNHO").length, 1);
  }
  // redo after undo is also still sound
  e.undo();
  e.redo();
  assert.match(lines(reopened(e), 0).find((l) => /Rodapé/.test(l.text))!.font, /Helvetica|NimbusSans/);
});

test("insert an image or stamp, undo and repeat the same image", () => {
  const png = redBlue(600, 400);
  const e = new PdfEngine();
  e.open(samplePdf(1));
  e.insertImages([png], -1, { page: "A4" });
  const first = nonWhite(e, 1);
  e.undo();
  e.insertImages([png], -1, { page: "A4" });
  assert.ok(nonWhite(e, 1) > first * 0.9, "the image page became blank after undoing and repeating");
  assert.ok(nonWhite(reopened(e), 1) > first * 0.9, "…and after saving and reopening");

  const stamp = redBlue();
  e.addAnnotation(0, { kind: "Stamp", rect: [300, 600, 500, 650], png: stamp });
  e.undo();
  e.addAnnotation(0, { kind: "Stamp", rect: [300, 600, 500, 650], png: stamp });
  for (const d of [e, reopened(e)]) {
    const [r, , b] = avg(d, 0, [305, 605, 395, 645]);
    assert.ok(r > 200 && b < 60, `the stamp vanished after undoing and repeating (${r}, ${b})`);
  }
});

test("a stamp stands upright on turned pages", () => {
  for (const rot of [0, 90, 180, 270]) {
    const e = new PdfEngine();
    e.open(samplePdf(1));
    if (rot) e.rotatePages([0], rot);
    const { width, height } = e.info().pages[0];
    const x = width / 2 - 100,
      y = height / 2 - 25;
    e.addAnnotation(0, { kind: "Stamp", rect: [x, y, x + 200, y + 50], png: redBlue() });
    for (const d of [e, reopened(e)]) {
      const left = avg(d, 0, [x + 10, y + 8, x + 90, y + 42]);
      const right = avg(d, 0, [x + 110, y + 8, x + 190, y + 42]);
      assert.ok(
        left[0] > 200 && left[2] < 60,
        `rotation ${rot}: the left half should be red (${left.map(Math.round)})`,
      );
      assert.ok(
        right[2] > 200 && right[0] < 60,
        `rotation ${rot}: the right half should be blue (${right.map(Math.round)})`,
      );
      const a = d.annotations(0).find((k) => k.kind === "Stamp")!;
      assert.ok(
        Math.abs(a.rect[0] - x) < 1 && Math.abs(a.rect[2] - (x + 200)) < 1,
        `rotation ${rot}: rectangle ${a.rect}`,
      );
    }
  }
});

test("the open password does not give the restricted permissions", () => {
  const e = new PdfEngine();
  e.open(samplePdf(1));
  const prot = e.exportProtected({
    userPassword: "abre123",
    permissions: { print: false, copy: false, edit: true, annotate: true },
  });
  const d = mupdf.Document.openDocument(prot, "application/pdf").asPDF()!;
  assert.equal(d.needsPassword(), true);
  assert.equal(d.authenticatePassword("abre123"), 2, "the open password must authenticate only as the user");
  assert.equal(d.hasPermission("copy"), false);
  assert.equal(d.hasPermission("print"), false);
  assert.equal(d.hasPermission("edit"), true);
});

test("saving and compressing do not bloat PDFs with object streams", () => {
  // many small pages: without "objstms" each object would go loose and the file would grow several times
  const src = new PdfEngine();
  src.open(samplePdf(60));
  const compact = src.save();
  const e = new PdfEngine();
  e.open(compact);
  e.addAnnotation(0, { kind: "Text", at: [100, 100], contents: "x" });
  const saved = e.save();
  assert.ok(saved.length < compact.length * 1.25, `saving bloated the file: ${compact.length} → ${saved.length}`);
  const r = e.exportCompressed("medium");
  assert.ok(r.after <= r.before && r.after <= saved.length, `compressing made it worse: ${saved.length} → ${r.after}`);
  const c = new PdfEngine();
  assert.equal(c.open(r.bytes).pageCount, 60);
  assert.equal(c.search("Texto da folha 60").length, 1);
});

test("a document waiting for its password survives a save; unlock with nothing pending fails", () => {
  const p = new PdfEngine();
  p.open(samplePdf(1));
  const locked = p.exportProtected({
    userPassword: "s3nha",
    permissions: { print: true, copy: true, edit: true, annotate: true },
  });

  const e = new PdfEngine();
  e.open(samplePdf(3));
  e.addAnnotation(0, { kind: "Text", at: [100, 100], contents: "x" });
  e.open(locked, "protegido");
  assert.equal(e.needsPassword(), true);
  assert.equal(e.info().pageCount, 3, "the current document stays open while the password does not come");
  e.save();
  assert.equal(e.needsPassword(), true, "saving must not discard the document that waits for a password");
  assert.throws(() => e.unlock("errada"), /Senha incorreta/);
  assert.equal(e.unlock("s3nha").pageCount, 1);
  assert.throws(() => e.unlock("qualquer"), /aguardando senha/);
  // reopening written bytes uses the password the engine already has
  const again = e.save();
  assert.equal(e.reopen(again, "protegido").pageCount, 1);
  assert.equal(e.info().encrypted, true);
  const other = new PdfEngine();
  other.open(samplePdf(2));
  assert.throws(() => other.reopen(again, "x"), /Senha incorreta/);
  assert.equal(other.info().pageCount, 2, "a failure to reopen does not replace the document");
});

test("content with q and no Q does not shift the header and footer", () => {
  assert.equal(openStates("q 1 0 0 1 0 0 cm q BT (a q ( b ) \\) q) Tj ET Q"), 1);
  assert.equal(openStates("q % q q q\n<71 71> Tj Q Q Q"), 0);
  assert.equal(openStates("q BI /W 1 /H 1 ID q q q\x00 EI q"), 2);
  assert.equal(openStates("/q gs q /Q Do"), 1);

  const doc = new mupdf.PDFDocument();
  const page = doc.addPage(
    [0, 0, 612, 792],
    0,
    doc.newDictionary(),
    "q 0.5 0 0 0.5 100 100 cm q 1 0 0 1 50 50 cm 0 0 10 10 re f",
  );
  doc.insertPage(-1, page);
  const e = new PdfEngine();
  e.open(new Uint8Array(doc.saveToBuffer("").asUint8Array()));
  e.addHeaderFooter({
    items: [
      { pos: "bc", text: "Rodapé no lugar" },
      { pos: "tl", text: "Topo" },
    ],
  });
  const foot = lines(e, 0).find((l) => /Rodapé/.test(l.text))!;
  assert.ok(Math.abs(foot.size - 10) < 0.2, `size ${foot.size}`);
  assert.ok(Math.abs((foot.bbox[0] + foot.bbox[2]) / 2 - 306) < 2 && foot.bbox[3] > 750, `position ${foot.bbox}`);
  const top = lines(e, 0).find((l) => /Topo/.test(l.text))!;
  assert.ok(Math.abs(top.bbox[0] - 28) < 2 && top.bbox[1] < 40, `top ${top.bbox}`);
});

test("OCR does not write to another document opened in the middle of the recognition", async () => {
  const e = new PdfEngine();
  e.open(samplePdf(1), "A");
  const other = samplePdf(2);
  await assert.rejects(
    e.ocrPage(0, async () => {
      e.open(other, "B");
      return [{ text: "TEXTO-DO-A", bbox: [10, 10, 200, 40] }];
    }),
    /trocado durante/,
  );
  assert.equal(e.info().pageCount, 2);
  assert.equal(e.info().dirty, false);
  assert.equal(e.search("TEXTO-DO-A").length, 0);
});

test("compressing many large images does not exhaust the memory", () => {
  // 12 photos of 2400×3400: without freeing the pixmaps on each round, hundreds of MB would be kept
  const w = 2400,
    h = 3400;
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false);
  const px = pix.getPixels();
  let s = 3;
  for (let i = 0; i < px.length; i += 3) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const x = (i / 3) % w,
      n = s % 20;
    px[i] = (x / w) * 200 + n;
    px[i + 1] = 90 + n;
    px[i + 2] = 200 - (x / w) * 150 + n;
  }
  const jpg = new Uint8Array(pix.asJPEG(92));
  pix.destroy();
  const e = new PdfEngine();
  e.imagesToPdf(
    Array.from({ length: 12 }, () => jpg),
    { page: "A4" },
    "scan",
  );
  // each page has its own copy of the image (as in a real scan)? makes sure of 12 distinct objects
  const before = process.memoryUsage().rss;
  const r = e.exportCompressed("medium");
  const grew = (process.memoryUsage().rss - before) / 1048576;
  assert.ok(r.images >= 1 && r.after < r.before, `${r.images} images, ${r.before} → ${r.after}`);
  assert.equal(e.info().pageCount, 12);
  assert.ok(e.save().length > 0, "the open document can still be saved");
  assert.ok(grew < 600, `memory grew ${Math.round(grew)} MB`);
});
