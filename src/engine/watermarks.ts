// Removes watermarks without touching the rest of the page.
//
// Recognises:
// - annotations of type Watermark;
// - content marked as a watermark (/Artifact << /Subtype /Watermark >> BDC … EMC), as Acrobat, Foxit
//   and PapyrusPDF itself write it;
// - layers (OCG) named "Watermark" or "Marca d'água";
// - forms (XObject) that Acrobat identifies as a watermark (/PieceInfo … /Private /Watermark);
// - the Word watermark: Word writes it as part of the header (/Artifact /Header). It is a part of the
//   header that sits in the middle of the page and is large; real headers stay in the top margin;
// - watermarks of old PapyrusPDF versions, which were not yet marked.
import * as mupdf from "mupdf";
import type { Rect } from "./types.ts";

export interface ContentOp {
  op: string;
  start: number;
  end: number;
  args: string;
}

const DELIM = /[\s()<>[\]{}/%]/;
const isDelim = (ch: string | undefined) => ch === undefined || DELIM.test(ch);

/**
 * Splits the page content into operators. `start` is the start of the operator's operands
 * (right after the operator before) and `end`, the end of the operator itself; `args` is the operands' text.
 */
export function scanContent(src: string): ContentOp[] {
  const ops: ContentOp[] = [];
  const n = src.length;
  let i = 0;
  let argStart = -1;
  const mark = () => {
    if (argStart < 0) argStart = i;
  };
  while (i < n) {
    const ch = src[i];
    if (ch === "%") {
      while (i < n && src[i] !== "\n" && src[i] !== "\r") i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "(") {
      mark();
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
    if (ch === "<" && src[i + 1] === "<") {
      mark();
      let level = 0;
      while (i < n) {
        if (src[i] === "<" && src[i + 1] === "<") {
          level++;
          i += 2;
          continue;
        }
        if (src[i] === ">" && src[i + 1] === ">") {
          level--;
          i += 2;
          if (level === 0) break;
          continue;
        }
        if (src[i] === "(") {
          let l = 1;
          i++;
          while (i < n && l > 0) {
            if (src[i] === "\\") i++;
            else if (src[i] === "(") l++;
            else if (src[i] === ")") l--;
            i++;
          }
          continue;
        }
        i++;
      }
      continue;
    }
    if (ch === "<") {
      mark();
      while (i < n && src[i] !== ">") i++;
      i++;
      continue;
    }
    if (ch === "[" || ch === "]" || ch === "{" || ch === "}") {
      mark();
      i++;
      continue;
    }
    if (ch === "/") {
      mark();
      i++;
      while (i < n && !isDelim(src[i])) i++;
      continue;
    }
    // number or operator
    let j = i;
    while (j < n && !isDelim(src[j])) j++;
    const tok = src.slice(i, j);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) {
      mark();
      i = j;
      continue;
    }
    const start = argStart < 0 ? i : argStart;
    if (tok === "BI") {
      // inline image: goes up to the EI that closes the binary data
      const id = src.indexOf("ID", j);
      const m = id < 0 ? null : /\sEI(?=[\s/[<(]|$)/.exec(src.slice(id));
      const end = m ? id + m.index + m[0].length : n;
      ops.push({ op: "BI", start, end, args: "" });
      i = end;
    } else {
      ops.push({ op: tok, start, end: j, args: src.slice(start, i).trim() });
      i = j;
    }
    argStart = -1;
  }
  return ops;
}

// ---------- reading the properties ----------

const R = (o: mupdf.PDFObject) => (o.isIndirect() ? o.resolve() : o);
const nameOf = (o: mupdf.PDFObject) => (o.isName() ? o.asName() : "");
const WATERMARK_NAME = /water\s*mark|marca\s*d.?[aá]gua/i;

/** Properties dictionary of a BDC: written right there (<<…>>) or a name in /Properties. */
function bdcProps(args: string, res: mupdf.PDFObject): { tag: string; inline: string; dict: mupdf.PDFObject | null } {
  const m = /^\/([^\s/<[(]+)\s*([\s\S]*)$/.exec(args);
  if (!m) return { tag: "", inline: "", dict: null };
  const rest = m[2].trim();
  if (rest.startsWith("<<")) return { tag: m[1], inline: rest, dict: null };
  const ref = /^\/([^\s/<[(]+)/.exec(rest);
  if (!ref || !res.isDictionary()) return { tag: m[1], inline: "", dict: null };
  const props = R(res.get("Properties"));
  const d = props.isDictionary() ? R(props.get(ref[1])) : null;
  return { tag: m[1], inline: "", dict: d?.isDictionary() ? d : null };
}

const inlineName = (txt: string, key: string) => new RegExp(`\\/${key}\\s*\\/([A-Za-z0-9_.-]+)`).exec(txt)?.[1] ?? "";

/** Kind of a marked part: surely a watermark, a header/footer (to measure) or another. */
function sectionKind(args: string, res: mupdf.PDFObject): "watermark" | "pagination" | "other" {
  const { tag, inline, dict } = bdcProps(args, res);
  if (tag === "OC" && dict) {
    // optional layer: the name of the layer counts (or of some layer of a group)
    const names: string[] = [];
    const n = dict.get("Name");
    if (n.isString()) names.push(n.asString());
    const ocgs = R(dict.get("OCGs"));
    if (ocgs.isArray())
      ocgs.forEach((o) => {
        const x = R(o).get("Name");
        if (x.isString()) names.push(x.asString());
      });
    return names.some((x) => WATERMARK_NAME.test(x)) ? "watermark" : "other";
  }
  if (tag !== "Artifact") return "other";
  const subtype = inline ? inlineName(inline, "Subtype") : dict ? nameOf(dict.get("Subtype")) : "";
  const type = inline ? inlineName(inline, "Type") : dict ? nameOf(dict.get("Type")) : "";
  if (/^watermark$/i.test(subtype)) return "watermark";
  if (/^(header|footer)$/i.test(subtype) || (/^pagination$/i.test(type) && !subtype)) return "pagination";
  return "other";
}

/** Is the XObject an Acrobat watermark (/PieceInfo), or in a watermark layer? */
function xobjectIsWatermark(xo: mupdf.PDFObject): boolean {
  if (!xo.isDictionary()) return false;
  const pi = R(xo.get("PieceInfo"));
  if (pi.isDictionary()) {
    let hit = false;
    pi.forEach((v) => {
      const priv = R(R(v).get("Private"));
      if (priv.isName() && /^watermark$/i.test(priv.asName())) hit = true;
    });
    if (hit) return true;
  }
  const oc = R(xo.get("OC"));
  if (oc.isDictionary()) {
    const n = oc.get("Name");
    if (n.isString() && WATERMARK_NAME.test(n.asString())) return true;
  }
  return false;
}

// ---------- measuring a part of the content ----------

/** Rectangle taken by what the part paints (fills, text and images; thin strokes do not count). */
function measure(
  tmp: mupdf.PDFDocument,
  res: mupdf.PDFObject,
  mediabox: Rect,
  content: string,
): { box: Rect | null; page: Rect } {
  const ref = tmp.addPage(mediabox, 0, res, content);
  tmp.insertPage(-1, ref);
  const page = tmp.loadPage(tmp.countPages() - 1);
  let box: Rect | null = null;
  const add = (r: number[]) => {
    if (!r || !Number.isFinite(r[0]) || r[2] < r[0]) return;
    box = box
      ? [Math.min(box[0], r[0]), Math.min(box[1], r[1]), Math.max(box[2], r[2]), Math.max(box[3], r[3])]
      : [r[0], r[1], r[2], r[3]];
  };
  const dev = new mupdf.Device({
    fillPath(path, _eo, ctm) {
      add(path.getBounds(null as unknown as mupdf.StrokeState, ctm));
    },
    fillText(text, ctm) {
      add(text.getBounds(null as unknown as mupdf.StrokeState, ctm));
    },
    strokeText(text, _s, ctm) {
      add(text.getBounds(null as unknown as mupdf.StrokeState, ctm));
    },
    fillImage(_img, ctm) {
      add(mupdf.Rect.transform([0, 0, 1, 1], ctm));
    },
    fillImageMask(_img, ctm) {
      add(mupdf.Rect.transform([0, 0, 1, 1], ctm));
    },
  });
  try {
    page.run(dev, mupdf.Matrix.identity);
  } catch {
    /* content that does not run on its own: stays unmeasured */
  }
  dev.close();
  const pb = page.getBounds() as Rect;
  dev.destroy();
  page.destroy();
  return { box, page: pb };
}

/** A part of a Word header that, by its position and size, is the watermark. */
function looksLikeWatermark(box: Rect | null, page: Rect): boolean {
  if (!box) return false;
  const W = page[2] - page[0],
    H = page[3] - page[1];
  const bw = box[2] - box[0],
    bh = box[3] - box[1];
  const cy = (box[1] + box[3]) / 2 - page[1];
  if (bw > 0.9 * W && bh > 0.9 * H) return false; // letterhead or a frame of the whole page
  return cy > 0.2 * H && cy < 0.8 * H && (bw > 0.3 * W || bh > 0.3 * H);
}

// ---------- removal ----------

const toLatin1 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return s;
};
const fromLatin1 = (s: string) => {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
};

/**
 * Removes (or only counts, with `dryRun`) the watermarks of a page. Returns how many it found.
 * Must be inside an operation of the document (so that it can be undone).
 */
export function removePageWatermarks(doc: mupdf.PDFDocument, index: number, dryRun = false): number {
  const page = doc.loadPage(index);
  let count = 0;
  // watermark annotations
  for (const a of page.getAnnotations()) {
    if (a.getType() === "Watermark") {
      count++;
      if (!dryRun) page.deleteAnnotation(a);
    }
  }
  const pageObj = page.getObject();
  page.destroy();

  const contents = pageObj.get("Contents");
  const parts: mupdf.PDFObject[] = [];
  if (contents.isArray())
    contents.forEach((v) => {
      parts.push(v);
    });
  else if (!contents.isNull()) parts.push(contents);
  if (!parts.length) return count;
  let src: string;
  try {
    src = parts.map((p) => toLatin1(p.readStream().asUint8Array())).join("\n");
  } catch {
    return count;
  }

  const res = R(pageObj.getInheritable("Resources"));
  const xobjects = res.isDictionary() ? R(res.get("XObject")) : null;
  const mb = R(pageObj.getInheritable("MediaBox"));
  const mediabox: Rect =
    mb.isArray() && mb.length === 4
      ? [R(mb.get(0)).asNumber(), R(mb.get(1)).asNumber(), R(mb.get(2)).asNumber(), R(mb.get(3)).asNumber()]
      : [0, 0, 612, 792];

  const ops = scanContent(src);
  const cut: [number, number][] = [];
  const stack: { start: number; kind: string; open: number }[] = [];
  const pagination: [number, number][] = []; // headers/footers to measure
  for (let k = 0; k < ops.length; k++) {
    const o = ops[k];
    if (o.op === "BDC" || o.op === "BMC") {
      stack.push({ start: o.start, kind: o.op === "BDC" ? sectionKind(o.args, res) : "other", open: k });
    } else if (o.op === "EMC") {
      const s = stack.pop();
      if (!s) continue;
      if (stack.some((x) => x.kind === "watermark")) continue; // already leaves together with the outer one
      if (s.kind === "watermark") cut.push([s.start, o.end]);
      else if (s.kind === "pagination" && !stack.some((x) => x.kind === "pagination"))
        pagination.push([s.start, o.end]);
    } else if (o.op === "Do" && xobjects?.isDictionary() && !stack.some((x) => x.kind === "watermark")) {
      const nm = /\/([^\s/]+)\s*$/.exec(o.args)?.[1];
      if (nm && xobjectIsWatermark(R(xobjects.get(nm)))) cut.push([o.start, o.end]);
    }
  }

  // Word headers: measures each one in a separate document
  if (pagination.length) {
    const tmp = new mupdf.PDFDocument();
    try {
      const tres = res.isDictionary() ? tmp.graftObject(res) : tmp.newDictionary();
      for (const [a, b] of pagination) {
        if (cut.some(([x, y]) => a >= x && b <= y)) continue;
        const body = src
          .slice(a, b)
          .replace(/^[\s\S]*?\bBDC\b/, "")
          .replace(/\bEMC\s*$/, "");
        const { box, page: pb } = measure(tmp, tres, mediabox, `q\n${body}\nQ`);
        if (looksLikeWatermark(box, pb)) cut.push([a, b]);
      }
    } finally {
      tmp.destroy();
    }
  }

  // PapyrusPDF watermarks with no marking, as old versions wrote them (the transparency's name + text);
  // up to 1.0.2 the name was PapiroGS
  for (const m of src.matchAll(/\/(?:Papyrus|Papiro)GS\d+ gs BT[\s\S]*?\bET\b/g)) {
    const a = m.index!,
      b = a + m[0].length;
    if (!cut.some(([x, y]) => a >= x && b <= y)) cut.push([a, b]);
  }

  if (!cut.length) return count;
  count += cut.length;
  if (dryRun) return count;
  cut.sort((x, y) => x[0] - y[0]);
  let out = "",
    pos = 0;
  for (const [a, b] of cut) {
    if (a < pos) continue;
    out += `${src.slice(pos, a)}\n`;
    pos = b;
  }
  out += src.slice(pos);
  pageObj.put("Contents", doc.addStream(fromLatin1(out), {}));
  return count;
}
