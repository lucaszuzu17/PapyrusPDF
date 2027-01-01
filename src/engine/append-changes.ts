// The changes of an open document, put into a second copy of the bytes it was opened from.
//
// MuPDF keeps a document's changes as "not written yet" only until the first time its bytes are written, whatever
// for: an auto-save draft, an export, a space audit. The next incremental save then leaves those changes out. So the
// open document of a signed file is never written; a copy of it, made here, is. Objects keep their numbers.
import type * as mupdf from "mupdf";
import { startsWithBytes } from "./save-options.ts";

const isBookkeeping = (o: mupdf.PDFObject): boolean => {
  if (!o.isDictionary()) return false;
  const type = o.get("Type");
  return type.isName() && (type.asName() === "ObjStm" || type.asName() === "XRef");
};

/** A value as text, the same for dictionaries whose keys are in another order. A stream's length is left out. */
function canonical(o: mupdf.PDFObject, isStreamDict = false): string {
  if (o.isIndirect()) return o.toString();
  const items: string[] = [];
  if (o.isArray()) {
    o.forEach((v) => {
      items.push(canonical(v));
    });
    return `[${items.join(" ")}]`;
  }
  if (!o.isDictionary()) return o.toString();
  o.forEach((v, key) => {
    if (!(isStreamDict && key === "Length")) items.push(`/${key} ${canonical(v)}`);
  });
  return `<<${items.sort().join(" ")}>>`;
}

/**
 * Compares two raw PDF streams directly from their MuPDF buffers without allocating JS Uint8Array copies.
 * Both `readRawStream()` calls complete before either WASM view is taken, so WASM memory cannot grow in between.
 */
function sameStream(x: mupdf.PDFObject, y: mupdf.PDFObject): boolean {
  const bx = x.readRawStream();
  let by: mupdf.Buffer | null = null;
  try {
    by = y.readRawStream();
    if (bx.getLength() !== by.getLength()) return false;
    return startsWithBytes(bx.asUint8Array(), by.asUint8Array());
  } finally {
    by?.destroy();
    bx.destroy();
  }
}

/** Is object `num` the same in both documents? */
function sameObject(a: mupdf.PDFDocument, b: mupdf.PDFDocument, num: number): boolean {
  if (num >= b.countObjects()) return false;
  const [x, y] = [a.newIndirect(num), b.newIndirect(num)];
  const stream = x.isStream();
  if (stream !== y.isStream()) return false;
  const [rx, ry] = [x.resolve(), y.resolve()];
  if (rx.toString() !== ry.toString() && canonical(rx, stream) !== canonical(ry, stream)) return false;
  return !stream || sameStream(x, y);
}

/** Numbers of the objects of `doc` that `other` does not have, or has differently. Deleted ones do not count. */
function changedObjects(doc: mupdf.PDFDocument, other: mupdf.PDFDocument): number[] {
  const out: number[] = [];
  const n = doc.countObjects();
  for (let num = 1; num < n; num++) {
    const o = doc.newIndirect(num).resolve();
    if (!o.isNull() && !isBookkeeping(o) && !sameObject(doc, other, num)) out.push(num);
  }
  return out;
}

/** Entries of the trailer that name the document's main objects. */
const TRAILER_KEYS = ["Root", "Info"];
const changedTrailer = (doc: mupdf.PDFDocument, other: mupdf.PDFDocument): string[] =>
  TRAILER_KEYS.filter((k) => doc.getTrailer().get(k).toString() !== other.getTrailer().get(k).toString());

/** `o`, of another document, as a value of `doc`: references keep their numbers. */
function copyValue(doc: mupdf.PDFDocument, o: mupdf.PDFObject): mupdf.PDFObject {
  if (o.isIndirect()) return doc.newIndirect(o.asIndirect());
  if (o.isArray()) {
    const out = doc.newArray();
    o.forEach((v) => {
      out.push(copyValue(doc, v));
    });
    return out;
  }
  if (o.isDictionary()) {
    const out = doc.newDictionary();
    o.forEach((v, key) => {
      out.put(String(key), copyValue(doc, v));
    });
    return out;
  }
  if (o.isBoolean()) return doc.newBoolean(o.asBoolean());
  // through the text: asNumber gives a 32-bit float, which is not exact for a large whole number
  if (o.isInteger()) return doc.newInteger(Number(o.toString()));
  if (o.isReal()) return doc.newReal(Number(o.toString()));
  if (o.isName()) return doc.newName(o.asName());
  if (o.isString()) return doc.newByteString(o.asByteString());
  return doc.newNull();
}

/** Puts into `copy`, opened from the same bytes as `doc`, what changed in `doc`. False when nothing did. */
export function copyChanges(doc: mupdf.PDFDocument, copy: mupdf.PDFDocument): boolean {
  const nums = changedObjects(doc, copy);
  const keys = changedTrailer(doc, copy);
  while (copy.countObjects() < doc.countObjects()) copy.createObject();
  for (const num of nums) {
    const from = doc.newIndirect(num);
    const to = copy.newIndirect(num);
    to.writeObject(copyValue(copy, from.resolve()));
    if (from.isStream()) {
      const buf = from.readRawStream();
      try {
        to.writeRawStream(buf);
      } finally {
        buf.destroy();
      }
    }
  }
  for (const k of keys) copy.getTrailer().put(k, copyValue(copy, doc.getTrailer().get(k)));
  return nums.length > 0 || keys.length > 0;
}

/** Does `copy` hold everything `doc` holds? */
export function holdsAllOf(doc: mupdf.PDFDocument, copy: mupdf.PDFDocument): boolean {
  return changedObjects(doc, copy).length === 0 && changedTrailer(doc, copy).length === 0;
}
