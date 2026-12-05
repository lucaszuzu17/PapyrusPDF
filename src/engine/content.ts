import * as mupdf from "mupdf";
import type { EngineContext } from "./context.ts";
import type { ImagePageOptions } from "./engine-types.ts";
import type { RGB } from "./types.ts";

/**
 * Adds operators at the end of the page content. The original content
 * is isolated in q/Q, and the new one is drawn in MuPDF page space
 * (y down) thanks to the inverse matrix of the page transform.
 */
export function appendContent(
  ctx: EngineContext,
  index: number,
  ops: string,
  fonts: Record<string, mupdf.PDFObject>,
  gstates: Record<string, number> = {},
  behind = false,
  xobjects: Record<string, mupdf.PDFObject> = {},
): void {
  const doc = ctx.d();
  const page = doc.loadPage(index);
  const pageObj = page.getObject();
  const inv = mupdf.Matrix.invert(page.getTransform());
  page.destroy();

  let res = pageObj.getInheritable("Resources");
  if (res.isNull()) {
    pageObj.put("Resources", doc.newDictionary());
    res = pageObj.get("Resources");
  }
  if (Object.keys(fonts).length) {
    if (res.get("Font").isNull()) res.put("Font", doc.newDictionary());
    const fontDict = res.get("Font");
    for (const [key, ref] of Object.entries(fonts)) fontDict.put(key, ref);
  }
  if (Object.keys(xobjects).length) {
    if (res.get("XObject").isNull()) res.put("XObject", doc.newDictionary());
    const xoDict = res.get("XObject");
    for (const [key, ref] of Object.entries(xobjects)) xoDict.put(key, ref);
  }
  if (Object.keys(gstates).length) {
    if (res.get("ExtGState").isNull()) res.put("ExtGState", doc.newDictionary());
    const gsDict = res.get("ExtGState");
    for (const [name, alpha] of Object.entries(gstates)) {
      let ref = ctx.gsRefs.get(name);
      if (!ref) {
        const gs = doc.newDictionary();
        gs.put("Type", doc.newName("ExtGState"));
        gs.put("ca", alpha);
        gs.put("CA", alpha);
        ref = doc.addObject(gs);
        ctx.gsRefs.set(name, ref);
      }
      gsDict.put(name, ref);
    }
  }

  const ours = `q\n${inv.map(n3).join(" ")} cm\n${ops}\nQ\n`;
  const arr = doc.newArray();
  const old = pageObj.get("Contents");
  const oldParts: mupdf.PDFObject[] = [];
  if (old.isArray())
    old.forEach((v) => {
      oldParts.push(v);
    });
  else if (!old.isNull()) oldParts.push(old);
  if (behind) {
    // draws before the original content (ends up underneath)
    arr.push(doc.addStream(ours, {}));
    for (const v of oldParts) arr.push(v);
  } else {
    // Malformed content may leave graphics states open (more "q" than "Q");
    // close them all, or the matrix left over would shift and resize what we write.
    let open = 0;
    try {
      open = openStates(oldParts.map((v) => (v.isStream() ? v.readStream().asString() : "")).join("\n"));
    } catch {
      /* unreadable stream: assume it is balanced */
    }
    arr.push(doc.addStream("q\n", {}));
    for (const v of oldParts) arr.push(v);
    arr.push(doc.addStream(`${"Q\n".repeat(open + 1)}${ours}`, {}));
  }
  pageObj.put("Contents", arr);
}

/** Builds a page with the image centred (portrait/landscape as the image). */
export function imagePage(doc: mupdf.PDFDocument, bytes: Uint8Array, opts: ImagePageOptions): mupdf.PDFObject {
  const img = new mupdf.Image(bytes);
  const w = img.getWidth(),
    h = img.getHeight();
  const kind = opts.page ?? "A4";
  const margin = kind === "image" ? 0 : (opts.margin ?? 24);
  let pw: number, ph: number;
  if (kind === "image") {
    const s = 842 / Math.max(w, h);
    pw = w * s;
    ph = h * s;
  } else {
    const [a, b] = kind === "Letter" ? [612, 792] : [595, 842];
    [pw, ph] = w > h ? [b, a] : [a, b];
  }
  const s = Math.min((pw - 2 * margin) / w, (ph - 2 * margin) / h);
  const iw = w * s,
    ih = h * s,
    x = (pw - iw) / 2,
    y = (ph - ih) / 2;
  const ref = liveImage(doc, img);
  const res = doc.newDictionary();
  const xo = doc.newDictionary();
  xo.put("Im0", ref);
  res.put("XObject", xo);
  const page = doc.addPage([0, 0, pw, ph], 0, res, `q ${n3(iw)} 0 0 ${n3(ih)} ${n3(x)} ${n3(y)} cm /Im0 Do Q`);
  img.destroy();
  return page;
}

/**
 * Adds the image to the document through a temporary document. `doc.addImage`
 * uses a MuPDF cache that survives undo: inserting, undoing and inserting the same
 * image again would return the reference of an object already deleted (blank page).
 */
export function liveImage(doc: mupdf.PDFDocument, img: mupdf.Image): mupdf.PDFObject {
  const tmp = new mupdf.PDFDocument();
  try {
    return doc.graftObject(tmp.addImage(img));
  } finally {
    tmp.destroy();
  }
}

/** How many "q" the content leaves without the matching "Q" (ignores texts, comments and inline images). */
export function openStates(src: string): number {
  const delim = (ch: string) => ch === undefined || /[\s()<>[\]{}/%]/.test(ch);
  let depth = 0,
    i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === "%") {
      while (i < n && src[i] !== "\n" && src[i] !== "\r") i++;
      continue;
    }
    if (ch === "(") {
      // literal text, with nested parentheses and escapes
      let level = 1;
      i++;
      while (i < n && level > 0) {
        if (src[i] === "\\") i++;
        else if (src[i] === "(") level++;
        else if (src[i] === ")") level--;
        i++;
      }
      continue;
    }
    if (ch === "<" && src[i + 1] !== "<") {
      while (i < n && src[i] !== ">") i++;
      i++;
      continue;
    } // text in hexadecimal
    if (delim(ch)) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && !delim(src[j])) j++;
    const tok = src.slice(i, j);
    i = j;
    if (tok === "q") depth++;
    else if (tok === "Q") depth = Math.max(0, depth - 1);
    else if (tok === "BI") {
      // inline image: skips the binary data up to the EI
      const id = src.indexOf("ID", i);
      const m = id < 0 ? null : /\sEI(?=[\s/[<(]|$)/.exec(src.slice(id));
      i = m ? id + m.index + m[0].length : n;
    }
  }
  return depth;
}

export const n3 = (v: number) => (Math.round(v * 1000) / 1000).toString();

export const rg = (c: RGB) => `${n3(c[0])} ${n3(c[1])} ${n3(c[2])} rg`;
