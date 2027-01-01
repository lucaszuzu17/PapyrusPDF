// Unit and integration tests for RenderCache, safe Transferable cloning,
// EngineContext revision invalidation, Type 3 shared font scanning, and system font caching.
// node --test test/render-cache.test.ts
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Worker } from "node:worker_threads";
import type { EngineContext } from "../src/engine/context.ts";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import { searchAsync } from "../src/engine/topics/render-text.ts";
import { pageType3Fonts, repairType3FontBBoxes } from "../src/engine/type3.ts";
import {
  cloneForTransfer,
  makeRenderCacheKey,
  RenderCache,
  type RenderCacheKey,
  scaleKey,
} from "../src/main/render-cache.ts";
import { clearSystemFontCache, findSystemFont, systemFontCacheStats } from "../src/main/system-fonts.ts";

function fakeBitmap(bytes: number, fill: number) {
  const rgba = new Uint8ClampedArray(bytes);
  rgba.fill(fill);
  return { width: bytes / 4, height: 1, rgba };
}

function samplePdf(pages = 3): Uint8Array {
  const buf = new mupdf.Buffer();
  const w = new mupdf.DocumentWriter(buf, "pdf", "");
  const helv = new mupdf.Font("Helvetica");
  for (let p = 0; p < pages; p++) {
    const dev = w.beginPage([0, 0, 595, 842]);
    const t = new mupdf.Text();
    t.showString(helv, [16, 0, 0, -16, 72, 120], `Page ${p + 1} hello world`);
    dev.fillText(t, mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, [0, 0, 0], 1);
    w.endPage();
  }
  w.close();
  const out = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  return out;
}

test("RenderCache enforces strict byte-bounded LRU eviction and rejects oversized entries", () => {
  const cache = new RenderCache(100);
  const k = (page: number): RenderCacheKey => ({
    docId: 1,
    docGen: 1,
    contentRev: 0,
    layerRev: 0,
    page,
    scale: 1,
  });

  // Oversized single entry (> 100 bytes) is rejected without polluting cache.
  assert.equal(cache.set(k(99), fakeBitmap(120, 9)), false);
  assert.equal(cache.stats().bytes, 0);
  assert.equal(cache.stats().entries, 0);

  // Fill to exact budget: 40 + 40 = 80 <= 100.
  assert.equal(cache.set(k(0), fakeBitmap(40, 10)), true);
  assert.equal(cache.set(k(1), fakeBitmap(40, 20)), true);
  assert.equal(cache.stats().bytes, 80);

  // Touch page 0 so page 1 becomes least-recently-used.
  assert.equal(cache.get(k(0))?.rgba[0], 10);

  // Adding 40 bytes evicts page 1 (LRU), keeping page 0 and page 2 (80 <= 100).
  assert.equal(cache.set(k(2), fakeBitmap(40, 30)), true);
  assert.equal(cache.get(k(1)), null);
  assert.equal(cache.get(k(0))?.rgba[0], 10);
  assert.equal(cache.get(k(2))?.rgba[0], 30);
  assert.equal(cache.stats().bytes, 80);
  assert.equal(cache.stats().evictions, 1);

  // Overwriting an existing key updates byte count accurately.
  assert.equal(cache.set(k(0), fakeBitmap(60, 40)), true);
  assert.equal(cache.stats().bytes, 100);
  assert.equal(cache.get(k(0))?.rgba[0], 40);
});

test("RenderCache invalidation matrix distinguishes every key dimension and quantizes scale jitter", () => {
  const cache = new RenderCache(1024);
  const base: RenderCacheKey = {
    docId: 1,
    docGen: 2,
    contentRev: 3,
    layerRev: 4,
    page: 5,
    scale: 1.2,
  };
  cache.set(base, fakeBitmap(16, 77));

  // Equivalent float jitter hits the exact same entry.
  assert.equal(scaleKey(1.2), scaleKey(1.2000000000000002));
  assert.equal(cache.get({ ...base, scale: 1.2000000000000002 })?.rgba[0], 77);

  // Changing ANY dimension must miss.
  const mutations: RenderCacheKey[] = [
    { ...base, docId: 2 },
    { ...base, docGen: 3 },
    { ...base, contentRev: 4 },
    { ...base, layerRev: 5 },
    { ...base, page: 6 },
    { ...base, scale: 1.25 },
  ];
  for (const mutated of mutations) {
    assert.notEqual(makeRenderCacheKey(mutated), makeRenderCacheKey(base));
    assert.equal(cache.get(mutated), null, `expected miss for ${makeRenderCacheKey(mutated)}`);
  }

  // invalidateDoc removes only entries belonging to that docId.
  cache.set({ ...base, docId: 2 }, fakeBitmap(16, 88));
  assert.equal(cache.invalidateDoc(1), 1);
  assert.equal(cache.get(base), null);
  assert.equal(cache.get({ ...base, docId: 2 })?.rgba[0], 88);
  assert.equal(cache.stats().bytes, 16);
});

test("cloneForTransfer transfers exclusive buffers zero-copy and never detaches cached/shared buffers", () => {
  // Exclusive standalone buffer: zero-copy transfer.
  const exclusive = new Uint8ClampedArray([1, 2, 3, 4]);
  const res1 = cloneForTransfer(exclusive, true);
  assert.equal(res1.rgba, exclusive);
  assert.deepEqual(res1.transfer, [exclusive.buffer]);

  // Cached/shared buffer (exclusive=false): cloned, original stays non-detached after structuredClone transfer!
  const cached = new Uint8ClampedArray([10, 20, 30, 40]);
  const res2 = cloneForTransfer(cached, false);
  assert.notEqual(res2.rgba.buffer, cached.buffer);
  const transferred = structuredClone(res2.rgba, { transfer: res2.transfer });
  assert.deepEqual([...transferred], [10, 20, 30, 40]);
  assert.equal(res2.rgba.buffer.byteLength, 0, "cloned transfer buffer was detached by move");
  assert.equal(cached.buffer.byteLength, 4, "original cached buffer remains intact and non-detached");
  assert.deepEqual([...cached], [10, 20, 30, 40]);

  // Subarray view into a larger buffer: must clone even when exclusive=true so parent buffer is not detached.
  const parent = new ArrayBuffer(16);
  const view = new Uint8ClampedArray(parent, 4, 4);
  view.set([5, 6, 7, 8]);
  const res3 = cloneForTransfer(view, true);
  assert.notEqual(res3.rgba.buffer, parent);
  structuredClone(res3.rgba, { transfer: res3.transfer });
  assert.equal(parent.byteLength, 16, "parent buffer was not detached");
  assert.deepEqual([...view], [5, 6, 7, 8]);
});

test("EngineContext revision counters advance across open, edits, undo, redo, layer toggle, and close", () => {
  const engine = new PdfEngine();
  const ctx = (engine as unknown as { ctx: EngineContext }).ctx;
  const cache = new RenderCache(8 * 1024 * 1024);

  const keyFor = (page: number, scale = 1): RenderCacheKey => {
    const rev = ctx.revisionState();
    return { docId: 1, ...rev, page, scale };
  };

  engine.open(samplePdf(2), "doc");
  const s0 = ctx.revisionState();
  assert.equal(s0.docGen, 1);
  assert.equal(s0.contentRev, 0);
  assert.equal(s0.layerRev, 0);

  // Cache rendered page 0.
  const r0 = engine.render(0, 1);
  cache.set(keyFor(0), r0);
  assert.ok(cache.get(keyFor(0)) !== null);

  // Mutation via ctx.op bumps contentRev -> cache misses.
  engine.addAnnotation(0, { kind: "Text", at: [50, 50], contents: "note" });
  const s1 = ctx.revisionState();
  assert.equal(s1.docGen, s0.docGen);
  assert.ok(s1.contentRev > s0.contentRev);
  assert.equal(cache.get(keyFor(0)), null);

  // Rotation bumps contentRev.
  engine.rotatePages([0], 90);
  const s2 = ctx.revisionState();
  assert.ok(s2.contentRev > s1.contentRev);

  // Undo and redo both bump contentRev (via forgetRefs).
  engine.undo();
  const s3 = ctx.revisionState();
  assert.ok(s3.contentRev > s2.contentRev);

  engine.redo();
  const s4 = ctx.revisionState();
  assert.ok(s4.contentRev > s3.contentRev);

  // OCG layer toggle helper bumps layerRev independently of contentRev.
  ctx.bumpLayerRev();
  const s5 = ctx.revisionState();
  assert.equal(s5.layerRev, 1);
  assert.equal(s5.contentRev, s4.contentRev);

  // Reopen bumps docGen and resets contentRev/layerRev.
  engine.reopen(samplePdf(1), "doc2");
  const s6 = ctx.revisionState();
  assert.ok(s6.docGen > s0.docGen);
  assert.equal(s6.contentRev, 0);
  assert.equal(s6.layerRev, 0);

  // Close bumps docGen and frees refs cleanly.
  engine.close();
  const s7 = ctx.revisionState();
  assert.ok(s7.docGen > s6.docGen);
});

test("repairType3FontBBoxes shares seenFonts across pages without losing detection", () => {
  // Build a multi-page PDF sharing one Type 3 font object with inverted FontBBox.
  const doc = new mupdf.PDFDocument();
  const charProc = doc.addStream("0 0 500 700 d1 50 50 400 600 re f", doc.newDictionary());
  const charProcs = doc.newDictionary();
  charProcs.put("a", charProc);

  const diffs = doc.newArray();
  diffs.push(65);
  diffs.push(doc.newName("a"));
  const enc = doc.newDictionary();
  enc.put("Type", doc.newName("Encoding"));
  enc.put("Differences", diffs);

  const widths = doc.newArray();
  widths.push(500);

  const bbox = doc.newArray();
  bbox.push(0);
  bbox.push(0);
  bbox.push(1);
  bbox.push(-1); // inverted!

  const matrix = doc.newArray();
  matrix.push(0.001);
  matrix.push(0);
  matrix.push(0);
  matrix.push(0.001);
  matrix.push(0);
  matrix.push(0);

  const fontDict = doc.newDictionary();
  fontDict.put("Type", doc.newName("Font"));
  fontDict.put("Subtype", doc.newName("Type3"));
  fontDict.put("FontBBox", bbox);
  fontDict.put("FontMatrix", matrix);
  fontDict.put("CharProcs", charProcs);
  fontDict.put("Encoding", enc);
  fontDict.put("FirstChar", 65);
  fontDict.put("LastChar", 65);
  fontDict.put("Widths", widths);
  const fontRef = doc.addObject(fontDict);

  for (let i = 0; i < 10; i++) {
    const fonts = doc.newDictionary();
    fonts.put("F1", fontRef);
    const res = doc.newDictionary();
    res.put("Font", fonts);
    const page = doc.addPage([0, 0, 595, 842], 0, res, "BT /F1 12 Tf 72 720 Td (A) Tj ET");
    doc.insertPage(-1, page);
  }

  const repaired = repairType3FontBBoxes(doc);
  assert.equal(repaired.size, 1, "shared Type 3 font recorded once across all 10 pages");
  const fb = fontDict.get("FontBBox").resolve();
  assert.ok(fb.get(3).asNumber() > fb.get(1).asNumber(), "inverted FontBBox was repaired");

  // Single-page pageType3Fonts still works standalone without shared sets.
  assert.equal(pageType3Fonts(doc.findPage(5)).length, 1);
  doc.destroy();
});

test("searchAsync yields cooperatively between pages and matches synchronous search", async () => {
  const engine = new PdfEngine();
  const ctx = (engine as unknown as { ctx: EngineContext }).ctx;
  engine.open(samplePdf(6), "search-doc");

  let yields = 0;
  const syncHits = engine.search("hello");
  const asyncHits = await searchAsync(ctx, "hello", {
    shouldYield: () => true,
    yieldIfNeeded: async () => {
      yields++;
    },
  });

  assert.equal(asyncHits.length, syncHits.length);
  assert.equal(asyncHits.length, 6);
  assert.equal(yields, 5, "yielded between each page boundary");
  engine.close();
});

test("system-fonts deduplicates subsetted font names onto one cached file buffer", () => {
  clearSystemFontCache();
  if (process.platform !== "win32") return;
  const a = findSystemFont("ABCDEF+Arial");
  const b = findSystemFont("ZYXWVU+Arial");
  if (!a || !b) return;
  assert.equal(a.file, b.file);
  assert.equal(a.data, b.data, "different subset prefixes share the exact same Uint8Array buffer");
  const stats = systemFontCacheStats();
  assert.equal(stats.files, 1);
  assert.ok(stats.bytes > 0 && stats.bytes <= stats.maxBytes);
  clearSystemFontCache();
  assert.equal(systemFontCacheStats().bytes, 0);
});

function hugePagePdf(): Uint8Array {
  const doc = new mupdf.PDFDocument();
  const page = doc.addPage([0, 0, 14_400, 14_400], 0, doc.newDictionary(), "");
  doc.insertPage(-1, page);
  const buf = doc.saveToBuffer("");
  const out = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  doc.destroy();
  return out;
}

test("engine-worker propagates non-cancel OCR errors and shuts down cleanly after OCR cancellation", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "papyrus-worker-test-"));
  const worker = new Worker(new URL("../src/main/engine-worker.ts", import.meta.url), {
    workerData: { ocrCache: cacheDir },
  });
  type Reply = { event?: string; id: number; result?: unknown; error?: string; refused?: string };
  const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let seq = 0;
  worker.on("message", (msg: Reply) => {
    if (msg.event) return;
    const w = waiting.get(msg.id);
    if (!w) return;
    waiting.delete(msg.id);
    if (msg.error) w.reject(new Error(msg.error));
    else if (msg.refused) w.reject(new Error(msg.refused));
    else w.resolve(msg.result);
  });
  const call = (doc: number, method: string, ...args: unknown[]) =>
    new Promise<unknown>((resolve, reject) => {
      const id = ++seq;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ id, doc, caller: "renderer", lang: "en", method, args });
    });

  try {
    // Regression #65: non-cancel OCR error (pixmap budget exceeded) must reject instead of returning cancelled: true.
    await call(1, "open", hugePagePdf(), "huge");
    await assert.rejects(call(1, "ocrPages", [0], 300, "eng", "neural", true), /40 MP|16384|invalid/i);

    // Regression #66: cancelOcr followed immediately by graceful shutdown ack + terminate exits cleanly.
    const scannedBuf = new mupdf.Buffer();
    const writer = new mupdf.DocumentWriter(scannedBuf, "pdf", "");
    const helv = new mupdf.Font("Helvetica");
    for (let p = 0; p < 4; p++) {
      const dev = writer.beginPage([0, 0, 595, 842]);
      const t = new mupdf.Text();
      t.showString(helv, [16, 0, 0, -16, 72, 120], `Shutdown test page ${p + 1}`);
      dev.fillText(t, mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, [0, 0, 0], 1);
      writer.endPage();
    }
    writer.close();
    const pdf4 = new Uint8Array(scannedBuf.asUint8Array());
    scannedBuf.destroy();

    await call(2, "open", pdf4, "scan4");
    const pOcr = call(2, "ocrPages", [0, 1, 2, 3], 150, "eng", "neural", true);
    await new Promise((r) => setTimeout(r, 150));
    await call(2, "cancelOcr");
    await pOcr;

    const shutdownId = ++seq;
    const shutdownAck = new Promise<unknown>((resolve, reject) => {
      waiting.set(shutdownId, { resolve, reject });
      worker.postMessage({ type: "shutdown", id: shutdownId });
    });
    assert.equal(await shutdownAck, true);
  } finally {
    await worker.terminate();
    rmSync(cacheDir, { recursive: true, force: true });
  }
});
