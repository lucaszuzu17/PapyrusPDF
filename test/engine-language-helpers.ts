// The engine worker and the readers that the language tests share.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after } from "node:test";
import { Worker } from "node:worker_threads";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import { generateTestPfx } from "../src/engine/sign.ts";
import { localeTag, type UiLang } from "../src/shared/i18n.ts";
import { sample } from "./fixtures.ts";

export const TMP = join(import.meta.dirname, "tmp");
export const LANGS: UiLang[] = ["pt", "en", "es"];
export const PFX_PASSWORD = "engine-language-test";
export const pfx = generateTestPfx("Maria Silva", PFX_PASSWORD);
export const NO_PERMISSIONS = { print: true, copy: false, edit: false, annotate: false };

// ---------- the worker ----------

type Reply = { event?: string; id: number; result?: unknown; error?: string; refused?: string };

const worker = new Worker(new URL("../src/main/engine-worker.ts", import.meta.url), {
  workerData: { ocrCache: join(TMP, "ocr-cache") },
});
const waiting = new Map<number, (reply: Reply) => void>();
let lastId = 0;
worker.on("message", (reply: Reply) => {
  if (reply.event) return;
  waiting.get(reply.id)?.(reply);
  waiting.delete(reply.id);
});
after(() => worker.terminate());

/** One call to tab `doc` of the engine worker, in `lang` (anything, to try what the main process never sends). */
export async function call(lang: unknown, doc: number, method: string, ...args: unknown[]): Promise<unknown> {
  const id = ++lastId;
  const reply = await new Promise<Reply>((resolve) => {
    waiting.set(id, resolve);
    worker.postMessage({ id, doc, caller: "renderer", lang, method, args });
  });
  if (reply.error !== undefined) throw new Error(reply.error);
  assert.equal(reply.refused, undefined, `${method} was refused`);
  return reply.result;
}

let lastDoc = 0;
/** The number of a tab that is not open yet. */
export const nextDoc = (): number => ++lastDoc;
/** Opens `bytes` in a new tab. */
export async function openTab(lang: unknown, bytes: Uint8Array, name = "contract"): Promise<number> {
  const doc = ++lastDoc;
  await call(lang, doc, "open", bytes, name);
  return doc;
}

// ---------- reading what was written ----------

/** All the text of a PDF, with `password` when it has one. */
export function textOf(bytes: Uint8Array, password = ""): string {
  const e = new PdfEngine();
  try {
    const { pageCount } = e.open(bytes, "check", password);
    const pages = Array.from({ length: pageCount }, (_, i) => e.pageText(i));
    return pages.flatMap((blocks) => blocks.flatMap((b) => b.lines.map((l) => l.text))).join("\n");
  } finally {
    e.close();
  }
}

/** The lines of the visible seal of the first signature of a PDF. */
export function sealLines(bytes: Uint8Array): string[] {
  const doc = mupdf.Document.openDocument(bytes, "application/pdf").asPDF();
  assert.ok(doc, "the signed file opens");
  try {
    const drawing = doc.findPage(0).get("Annots").get(0).get("AP").get("N").readStream().asString();
    return [...drawing.matchAll(/<([0-9a-f]+)> Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1"));
  } finally {
    doc.destroy();
  }
}

/** Today's date as the language writes it. */
export const today = (lang: UiLang): string => new Date().toLocaleDateString(localeTag(lang));

export function withFolder<T>(fn: (folder: string) => Promise<T>): Promise<T> {
  mkdirSync(TMP, { recursive: true });
  const folder = mkdtempSync(join(TMP, "language-"));
  return fn(folder).finally(() => rmSync(folder, { recursive: true, force: true }));
}

export function protectedPdf(): Uint8Array {
  const e = new PdfEngine();
  try {
    e.open(sample(1), "locked");
    return e.exportProtected({ userPassword: "right", permissions: NO_PERMISSIONS });
  } finally {
    e.close();
  }
}

export const signRequest = {
  pfxBytes: pfx,
  password: PFX_PASSWORD,
  reason: "Approval",
  location: "Manaus",
  visible: { page: 0, rect: [60, 600, 300, 680] },
};
