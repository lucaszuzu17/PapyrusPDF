// Rigorous OCR quality, alignment, orientation, lazy-loading, idle-unload, and cancellation tests.
// node --test test/ocr-quality-perf.test.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { type Transferable, Worker } from "node:worker_threads";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import { createOcrManager, createRecognizer } from "../src/engine/ocr-node.ts";
import { isOcrCancelled } from "../src/engine/ocr-paddle.ts";
import { planRecBatches } from "../src/engine/ocr-paddle-ops.ts";
import { preprocessPixelsForOcr, type QuarterTurn } from "../src/engine/ocr-prep.ts";
import { generateTestPfx } from "../src/engine/sign.ts";
import { ocrPage } from "../src/engine/topics/ocr-layer.ts";
import { createOcrPool } from "../src/main/ocr-pool.ts";
import type { OcrWorkerResponse } from "../src/main/ocr-worker.ts";

interface LineSpec {
  text: string;
  x: number;
  y: number;
  size: number;
}

function winAnsiHex(text: string): string {
  let hex = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const b = cp === 0x2014 ? 0x97 : cp <= 0xff ? cp : 0x3f;
    hex += b.toString(16).padStart(2, "0");
  }
  return hex;
}

function renderLinesRgb(
  lines: LineSpec[],
  dpi = 240,
  rotateDeg: QuarterTurn = 0,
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
  const scale = dpi / 72;
  const m = rotateDeg
    ? mupdf.Matrix.concat(mupdf.Matrix.scale(scale, scale), mupdf.Matrix.rotate(rotateDeg))
    : mupdf.Matrix.scale(scale, scale);
  const pix = p.toPixmap(m, mupdf.ColorSpace.DeviceRGB, false, true);
  const out = { pixels: new Uint8Array(pix.getPixels()), w: pix.getWidth(), h: pix.getHeight() };
  pix.destroy();
  p.destroy();
  doc.destroy();
  return out;
}

function rgbToJpeg(pixels: Uint8Array, w: number, h: number, quality = 88): Uint8Array {
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false);
  pix.getPixels().set(pixels);
  const jpg = new Uint8Array(pix.asJPEG(quality));
  pix.destroy();
  return jpg;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  let prev = new Int32Array(n + 1);
  let curr = new Int32Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function computeCer(expected: string, actual: string): number {
  const a = expected.replace(/\s+/g, " ").trim();
  const b = actual.replace(/\s+/g, " ").trim();
  return a.length ? levenshtein(a, b) / a.length : 0;
}

const pageTextFlat = (e: PdfEngine, p = 0) =>
  e
    .pageText(p)
    .flatMap((b) => b.lines.map((l) => l.text))
    .join(" ");

test("lazy loading: importing engine and OCR modules does not load onnxruntime-node or tesseract.js", () => {
  const repoRoot = join(import.meta.dirname, "..");
  const script = `
    import { mupdf, PdfEngine } from ${JSON.stringify(pathToFileURL(join(repoRoot, "src/engine/core.ts")).href)};
    import { isTesseractLoaded } from ${JSON.stringify(pathToFileURL(join(repoRoot, "src/engine/ocr-node.ts")).href)};
    import { isOrtLoaded } from ${JSON.stringify(pathToFileURL(join(repoRoot, "src/engine/ocr-paddle.ts")).href)};
    const d = new mupdf.PDFDocument();
    d.insertPage(-1, d.addPage([0, 0, 595, 842], 0, d.newDictionary(), ""));
    const buf = d.saveToBuffer("");
    const bytes = new Uint8Array(buf.asUint8Array());
    buf.destroy();
    d.destroy();
    const e = new PdfEngine();
    e.open(bytes, "blank");
    e.render(0, 1);
    const out = { ort: isOrtLoaded(), tess: isTesseractLoaded(), needs: e.needsOcr(0) };
    e.close();
    console.log(JSON.stringify(out));
  `;
  const stdout = execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" }).trim();
  const parsed = JSON.parse(stdout) as { ort: boolean; tess: boolean; needs: boolean };
  assert.equal(parsed.ort, false, "onnxruntime-node must stay unloaded during reading");
  assert.equal(parsed.tess, false, "tesseract.js must stay unloaded during reading");
  assert.equal(parsed.needs, true, "blank page reports needsOcr=true");
});

test("width-adaptive batching keeps batch sizes bounded and avoids mixing extreme widths", () => {
  const boxes = [
    { x0: 0, y0: 0, x1: 60, y1: 40, score: 0.9 },
    { x0: 0, y0: 50, x1: 70, y1: 90, score: 0.9 },
    { x0: 0, y0: 100, x1: 75, y1: 140, score: 0.9 },
    { x0: 0, y0: 150, x1: 80, y1: 190, score: 0.9 },
    { x0: 0, y0: 200, x1: 1200, y1: 240, score: 0.9 },
    { x0: 0, y0: 250, x1: 1250, y1: 290, score: 0.9 },
  ];
  const plans = planRecBatches(boxes, 4, 1.35, 3200);
  assert.ok(plans.length >= 2, "short and wide lines must not share one batch");
  for (const p of plans) {
    assert.ok(p.items.length <= 4, "batch size capped at 4");
    assert.ok(p.items.length * p.maxW <= 3200 || p.items.length === 1, "padded width budget respected");
  }
  const covered = plans.flatMap((p) => p.items.map((x) => x.origIdx)).sort((a, b) => a - b);
  assert.deepEqual(covered, [0, 1, 2, 3, 4, 5], "every box is scheduled once");
});

test("preprocessPixelsForOcr skips PNG encoding when encodePng is false while preserving grayscale output", () => {
  const img = renderLinesRgb([{ text: "Sample text line for preprocessing", x: 60, y: 740, size: 15 }], 150);
  const withPng = preprocessPixelsForOcr(img.pixels, img.w, img.h, 3, false, true);
  const withoutPng = preprocessPixelsForOcr(img.pixels, img.w, img.h, 3, false, false);
  assert.ok(withPng.png.length > 100, "encodePng=true produces PNG bytes");
  assert.equal(withoutPng.png.length, 0, "encodePng=false skips PNG encoding");
  assert.equal(withoutPng.deskewDeg, withPng.deskewDeg);
  assert.deepEqual(withoutPng.gray, withPng.gray, "grayscale pixels are identical");
});

test("PT, EN, ES synthetic scans verify low CER, 2-column alignment, low quality, save and reopen", async () => {
  const rec = await createRecognizer(join(tmpdir(), "papyrus-qp-test"), "por", "neural");
  assert.equal(rec.engineKind, "paddle");
  try {
    // Page 0: Trilingual accents + dense lines
    const multiLines: LineSpec[] = [
      { text: "Ação técnica: documentação, aprovação e revisão", x: 50, y: 760, size: 13 },
      { text: "Información oficial de España, México y Perú", x: 50, y: 730, size: 13 },
      { text: "Quarterly audit report: revenue $12,450.80 approved", x: 50, y: 700, size: 13 },
      { text: "Protocolo definitivo BR-90451-SP sem ressalvas", x: 50, y: 670, size: 13 },
    ];
    const p0Img = renderLinesRgb(multiLines, 240);

    // Page 1: Two-column layout (verifying distinct X alignment)
    const twoColLines: LineSpec[] = [
      { text: "Left column header", x: 45, y: 760, size: 13 },
      { text: "Right column header", x: 330, y: 760, size: 13 },
      { text: "Contrato mensal", x: 45, y: 730, size: 13 },
      { text: "R$ 3.200,00", x: 330, y: 730, size: 13 },
      { text: "Suporte local", x: 45, y: 700, size: 13 },
      { text: "R$ 1.850,50", x: 330, y: 700, size: 13 },
    ];
    const p1Img = renderLinesRgb(twoColLines, 240);

    // Page 2: Low-quality shadowed & compressed scan
    const lowQLines: LineSpec[] = [
      { text: "LAUDO TECNICO DE QUALIDADE 2026", x: 55, y: 740, size: 15 },
      { text: "Verificacao de iluminacao e contraste em Campinas", x: 55, y: 700, size: 13 },
      { text: "Codigo de registro: QA-77412-BR", x: 55, y: 665, size: 13 },
    ];
    const p2Raw = renderLinesRgb(lowQLines, 220);
    const p2Shadow = new Uint8Array(p2Raw.pixels.length);
    for (let y = 0; y < p2Raw.h; y++) {
      for (let x = 0; x < p2Raw.w; x++) {
        const f = 0.95 - 0.55 * (x / p2Raw.w);
        const i = (y * p2Raw.w + x) * 3;
        p2Shadow[i] = Math.round(p2Raw.pixels[i] * f);
        p2Shadow[i + 1] = Math.round(p2Raw.pixels[i + 1] * f);
        p2Shadow[i + 2] = Math.round(p2Raw.pixels[i + 2] * f);
      }
    }

    const e = new PdfEngine();
    e.imagesToPdf(
      [
        rgbToJpeg(p0Img.pixels, p0Img.w, p0Img.h, 88),
        rgbToJpeg(p1Img.pixels, p1Img.w, p1Img.h, 88),
        rgbToJpeg(p2Shadow, p2Raw.w, p2Raw.h, 68),
      ],
      { page: "A4" },
      "qp-corpus",
    );

    assert.equal(e.needsOcr(0), true);
    const r0 = await e.ocrPage(0, rec.recognize, 300, true);
    const r1 = await e.ocrPage(1, rec.recognize, 300, true);
    const r2 = await e.ocrPage(2, rec.recognize, 300, true);

    assert.ok(r0.words >= 20, `page 0 expected >= 20 words, got ${r0.words}`);
    assert.ok(r1.words >= 10, `page 1 expected >= 10 words, got ${r1.words}`);
    assert.equal(r2.shadowRemoved, true, "shadow removal triggered on dark gradient");

    const cer0 = computeCer(multiLines.map((l) => l.text).join(" "), pageTextFlat(e, 0));
    assert.ok(cer0 <= 0.03, `trilingual CER too high: ${(cer0 * 100).toFixed(2)}% -> "${pageTextFlat(e, 0)}"`);

    const cer2 = computeCer(lowQLines.map((l) => l.text).join(" "), pageTextFlat(e, 2));
    assert.ok(
      cer2 <= 0.05,
      `low-quality shadowed CER too high: ${(cer2 * 100).toFixed(2)}% -> "${pageTextFlat(e, 2)}"`,
    );

    // Verify 2-column selectable text alignment (left column x0 < 220 pt, right column x0 > 260 pt)
    const p1Blocks = e.pageText(1);
    const allLines1 = p1Blocks.flatMap((b) => b.lines);
    const leftHit = allLines1.find((l) => l.text.includes("Contrato"));
    const rightHit = allLines1.find((l) => l.text.includes("3.200,00"));
    assert.ok(leftHit, "left column text found");
    assert.ok(rightHit, "right column text found");
    assert.ok(leftHit.bbox[0] < 220, `left column x0 should be < 220, got ${leftHit.bbox[0]}`);
    assert.ok(rightHit.bbox[0] > 260, `right column x0 should be > 260, got ${rightHit.bbox[0]}`);

    // Save & reopen persistence check: search, copy (exportText), and needsOcr=false
    const savedBytes = e.save();
    e.close();

    const reopened = new PdfEngine();
    reopened.open(savedBytes, "qp-reopened");
    assert.equal(reopened.needsOcr(0), false, "reopened page 0 is searchable");
    assert.equal(reopened.needsOcr(1), false, "reopened page 1 is searchable");
    assert.equal(reopened.needsOcr(2), false, "reopened page 2 is searchable");
    assert.ok(reopened.search("documentação").length >= 1, "accented PT search works after save/reopen");
    assert.ok(reopened.search("España").length >= 1, "accented ES search works after save/reopen");
    assert.ok(reopened.search("QA-77412-BR").length >= 1, "low-quality page search works after save/reopen");
    const exported = reopened.exportText();
    assert.match(exported, /Quarterly audit report/);
    assert.match(exported, /3\.200,00/);
    reopened.close();
  } finally {
    await rec.dispose();
  }
});

test("orientation correction handles 90, 180, and 270 degree rotations with low CER and clean undo", async () => {
  const lines: LineSpec[] = [
    { text: "RELATORIO ANUAL DE ENGENHARIA 2026", x: 55, y: 745, size: 16 },
    { text: "Primeira secao: analise de desempenho e estabilidade", x: 55, y: 705, size: 14 },
    { text: "Segunda secao: verificacao de orientacao automatica", x: 55, y: 670, size: 14 },
    { text: "Aprovado em Sao Paulo sem pendencias tecnicas", x: 55, y: 635, size: 14 },
  ];
  const expected = lines.map((l) => l.text).join(" ");
  const rec = await createRecognizer(join(tmpdir(), "papyrus-qp-ori"), "por", "neural");
  try {
    for (const badRot of [90, 180, 270] as QuarterTurn[]) {
      const img = renderLinesRgb(lines, 200, badRot);
      const e = new PdfEngine();
      e.imagesToPdf([rgbToJpeg(img.pixels, img.w, img.h)], { page: "A4" }, `rot_${badRot}`);
      const origRot = e.pageRotation(0);

      const r = await e.ocrPage(0, rec.recognize, 220, true);
      const expectedFix = ((360 - badRot) % 360) as QuarterTurn;
      assert.equal(r.orientedDeg, expectedFix, `rotation ${badRot} must fix by ${expectedFix}`);
      assert.equal(e.pageRotation(0), (origRot + expectedFix) % 360);

      const cer = computeCer(expected, pageTextFlat(e, 0));
      assert.ok(cer <= 0.04, `rotated ${badRot} CER too high: ${(cer * 100).toFixed(2)}%`);

      e.undo();
      assert.equal(e.pageRotation(0), origRot, `undo restores original rotation for ${badRot}`);
      assert.equal(e.needsOcr(0), true, `undo removes OCR layer for ${badRot}`);
      e.close();
    }
  } finally {
    await rec.dispose();
  }
});

test("OCR on a digitally signed PDF marks the document for full rewrite", async () => {
  const pfx = generateTestPfx("OCR Sign Tester", "ocr-sign-pass");
  const img = renderLinesRgb([{ text: "Signed scanned contract page 2026", x: 60, y: 740, size: 15 }], 200);
  const base = new PdfEngine();
  base.imagesToPdf([rgbToJpeg(img.pixels, img.w, img.h)], { page: "A4" }, "signed-scan");
  const { bytes: signedBytes } = base.signDigital({ pfxBytes: pfx, password: "ocr-sign-pass" });
  base.close();

  const rec = await createRecognizer(join(tmpdir(), "papyrus-qp-sign"), "por", "neural");
  const e = new PdfEngine();
  try {
    e.open(signedBytes, "signed-scan");
    assert.equal(e.saveMode(), "incremental", "fresh signed PDF starts in incremental mode");
    await e.ocrPage(0, rec.recognize, 200, true);
    assert.equal(e.saveMode(), "rewrite", "OCR mutation switches signed PDF to rewrite mode");
  } finally {
    e.close();
    await rec.dispose();
  }
});

test("cancellation aborts mid-page OCR cleanly without mutating the document", async () => {
  const lines: LineSpec[] = Array.from({ length: 18 }, (_, i) => ({
    text: `Line ${i + 1}: cancellation check with dense text content and numbers 123456`,
    x: 45,
    y: 780 - i * 36,
    size: 12,
  }));
  const img = renderLinesRgb(lines, 240);
  const e = new PdfEngine();
  e.imagesToPdf([rgbToJpeg(img.pixels, img.w, img.h)], { page: "A4" }, "cancel-test");
  const rec = await createRecognizer(join(tmpdir(), "papyrus-qp-cancel"), "por", "neural");
  try {
    let cancelled = false;
    const ctx = (e as unknown as { ctx: Parameters<typeof ocrPage>[0] }).ctx;
    let checks = 0;
    const isCancelled = () => {
      checks++;
      return cancelled;
    };
    // Warm up session once, then trigger cancellation after 40ms (mid-recognition batches).
    const warm = new PdfEngine();
    warm.imagesToPdf([rgbToJpeg(img.pixels, img.w, img.h)], { page: "A4" }, "warm");
    await warm.ocrPage(0, rec.recognize, 150, true);
    warm.close();

    const timer = setTimeout(() => {
      cancelled = true;
    }, 40);
    const t0 = performance.now();
    await assert.rejects(
      () => ocrPage(ctx, 0, rec.recognize, 300, true, isCancelled),
      (err: unknown) => isOcrCancelled(err),
      "expected OcrCancelledError",
    );
    clearTimeout(timer);
    const cancelLatency = performance.now() - t0 - 40;
    assert.ok(checks >= 2, "cancel callback polled during OCR");
    assert.ok(cancelLatency < 600, `cancel latency too slow: ${cancelLatency.toFixed(1)} ms`);
    assert.equal(e.needsOcr(0), true, "cancelled OCR left page unmodified");
    assert.equal(e.info().canUndo, false, "cancelled OCR added no undo entry");
  } finally {
    e.close();
    await rec.dispose();
  }
});

test("createOcrManager isolates main and type3 slots and auto-unloads after idle timeout", async () => {
  const cacheDir = join(tmpdir(), `papyrus-mgr-${process.pid}`);
  const mgr = createOcrManager({ cachePath: cacheDir, idleMs: 120 });
  try {
    const main = await mgr.acquire("por", "en", "neural", "main");
    assert.equal(main.engineKind, "paddle");
    const t3 = await mgr.acquire("por", "en", "fast", "type3");
    assert.equal(t3.engineKind, "tesseract");
    // Both slots stay resident concurrently (Type 3 recovery does not evict PaddleOCR).
    assert.equal(mgr.stats().slots.length, 2);
    assert.equal(mgr.stats().activeJobs, 2);
    main.release();
    t3.release();
    assert.equal(mgr.stats().activeJobs, 0);

    await new Promise((r) => setTimeout(r, 280));
    assert.equal(mgr.stats().slots.length, 0, "idle timeout auto-unloaded all OCR sessions");
  } finally {
    await mgr.dispose();
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("dedicated ocr-worker executes off-thread with zero-copy transfer, cancellation, and clean disposal", async () => {
  const workerUrl = pathToFileURL(join(import.meta.dirname, "../src/main/ocr-worker.ts"));
  const worker = new Worker(workerUrl, {
    workerData: { ocrCache: join(tmpdir(), `papyrus-worker-${process.pid}`), idleMs: 5000 },
  });
  let seq = 0;
  const pending = new Map<number, (msg: OcrWorkerResponse) => void>();
  worker.on("message", (msg: OcrWorkerResponse) => {
    const cb = pending.get(msg.id);
    if (!cb) return;
    pending.delete(msg.id);
    cb(msg);
  });
  const send = (payload: Record<string, unknown>, transfer: Transferable[] = []) =>
    new Promise<OcrWorkerResponse>((resolve) => {
      const id = ++seq;
      pending.set(id, resolve);
      worker.postMessage({ ...payload, id }, transfer);
    });

  try {
    const img = renderLinesRgb(
      [
        { text: "Off-thread OCR worker verification 2026", x: 50, y: 740, size: 15 },
        { text: "Documentação técnica aprovada com êxito", x: 50, y: 700, size: 14 },
      ],
      220,
    );
    const prep = preprocessPixelsForOcr(img.pixels, img.w, img.h, 3, false, false);

    // 1. Pre-cancelled job returns cancelled=true immediately
    const baseReq = { width: prep.width, height: prep.height, comps: 1, langs: "por", quality: "neural", uiLang: "en" };
    worker.postMessage({ type: "cancel", jobId: 99 });
    const cancelledRes = await send({ type: "recognize", jobId: 99, buf: new Uint8Array(prep.gray), ...baseReq });
    assert.equal(cancelledRes.ok, false);
    if (!cancelledRes.ok) assert.equal(cancelledRes.cancelled, true);

    // 2. Zero-copy ArrayBuffer transfer succeeds and detaches caller's buffer
    const transferBuf = new Uint8Array(prep.gray);
    const res = await send({ type: "recognize", jobId: 100, buf: transferBuf, ...baseReq }, [transferBuf.buffer]);
    assert.equal(transferBuf.byteLength, 0, "buffer was transferred zero-copy to worker");
    assert.equal(res.ok, true);
    if (res.ok) {
      const text = (res.words ?? []).map((w) => w.text).join(" ");
      assert.match(text, /worker verification/i);
      assert.match(text, /Documentação/);
    }

    // 3. Explicit dispose clears worker slots
    assert.equal((await send({ type: "dispose" })).ok, true);
    const st = await send({ type: "stats" });
    assert.equal(st.ok, true);
    if (st.ok) assert.equal(st.stats?.slots.length, 0);
  } finally {
    await worker.terminate();
  }
});

test("OCR rejects oversized page dimensions and excessive DPI before allocating a Pixmap", async () => {
  const doc = new mupdf.PDFDocument();
  doc.insertPage(-1, doc.addPage([0, 0, 14400, 14400], 0, doc.newDictionary(), ""));
  const buf = doc.saveToBuffer("");
  const bytes = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  doc.destroy();

  const e = new PdfEngine({ lang: "en" });
  e.open(bytes, "huge-page");
  const noopRec = async () => [];
  try {
    await assert.rejects(() => e.ocrPage(0, noopRec, 300, true), /not valid.*40 MP/i, "huge page rejected at 300 DPI");
    await assert.rejects(() => e.ocrPage(0, noopRec, 2000, true), /not valid/i, "DPI > 1200 rejected");
  } finally {
    e.close();
  }
});

test("createOcrPool is lazy, runs 2 workers in parallel, cancels under 300 ms, and disposes cleanly", async () => {
  const cacheDir = join(tmpdir(), `papyrus-pool-${process.pid}`);
  const pool = createOcrPool({ cachePath: cacheDir, workerCount: 2, idleMs: 10_000 });
  const recOpts = { lang: "por", quality: "best" as const, uiLang: "en" };
  try {
    assert.deepEqual(pool.stats(), { activeWorkers: 0, queuedJobs: 0 }, "zero workers before first OCR call");
    const img = renderLinesRgb(
      [
        { text: "Parallel OCR pool page verification 2026", x: 45, y: 750, size: 14 },
        { text: "Documentação técnica processada em paralelo", x: 45, y: 710, size: 14 },
      ],
      220,
    );
    const prep = preprocessPixelsForOcr(img.pixels, img.w, img.h, 3, false, false);
    const run = (jobId: string) => pool.recognizeRgb(jobId, prep.gray, prep.width, prep.height, 1, recOpts);

    // 1. Multi-page parallel execution spawns 2 workers and recognizes all 4 pages accurately
    const results = await Promise.all([0, 1, 2, 3].map(() => run("job-par")));
    assert.equal(pool.stats().activeWorkers, 2, "multi-page workload scaled up to 2 workers");
    for (const r of results) {
      assert.equal(r.engine, "paddle");
      const text = r.words.map((w) => w.text).join(" ");
      assert.match(text, /Parallel OCR pool/i);
      assert.match(text, /Documentação/);
    }

    // 2. Orientation probe runs cleanly on live pool
    const ori = await pool.detectOrientation("job-ori", img.pixels, img.w, img.h, "en");
    assert.equal(ori.angle, 0);
    assert.ok(ori.confidence > 0.5);

    // 3. Mid-job cancellation rejects in-flight and queued requests in < 300 ms
    const [c1, c2] = [run("job-cancel"), run("job-cancel")];
    const tc0 = performance.now();
    pool.cancel("job-cancel");
    await assert.rejects(() => c1, isOcrCancelled);
    await assert.rejects(() => c2, isOcrCancelled);
    const cancelMs = performance.now() - tc0;
    assert.ok(cancelMs < 300, `pool cancel latency too slow: ${cancelMs.toFixed(1)} ms`);

    // 4. Subsequent non-cancelled job succeeds after cancellation
    const after = await run("job-after");
    assert.match(after.words.map((w) => w.text).join(" "), /Parallel OCR pool/i);

    // 5. Regression (#66): cancel mid-ONNX run followed immediately by dispose() exits cleanly without aborting host
    const denseLines: LineSpec[] = Array.from({ length: 14 }, (_, i) => ({
      text: `Shutdown stress line ${i + 1}: verifying native ORT release after cancel`,
      x: 45,
      y: 780 - i * 44,
      size: 12,
    }));
    const dense = renderLinesRgb(denseLines, 240);
    const densePrep = preprocessPixelsForOcr(dense.pixels, dense.w, dense.h, 3, false, false);
    const mid1 = pool.recognizeRgb("job-term", densePrep.gray, densePrep.width, densePrep.height, 1, recOpts);
    const mid2 = pool.recognizeRgb("job-term", densePrep.gray, densePrep.width, densePrep.height, 1, recOpts);
    await new Promise((r) => setTimeout(r, 80));
    pool.cancel("job-term");
    await assert.rejects(() => mid1, isOcrCancelled);
    await assert.rejects(() => mid2, isOcrCancelled);
    const tDisp = performance.now();
    await pool.dispose();
    assert.ok(performance.now() - tDisp < 3000, "graceful dispose completed within timeout");
  } finally {
    await pool.dispose();
    assert.deepEqual(pool.stats(), { activeWorkers: 0, queuedJobs: 0 }, "dispose terminated all workers");
    rmSync(cacheDir, { recursive: true, force: true });
  }
});
