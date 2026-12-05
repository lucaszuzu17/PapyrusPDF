import * as mupdf from "mupdf";
import type { EngineContext } from "../context.ts";
import { pdfUnicodeString } from "../encoding.ts";
import { detectHeadingOutline } from "../heading-outline.ts";
import type { AttachmentInfo, DocInfo, LayerInfo, LinkInfo, OutlineNode, Rect, TextBlock } from "../types.ts";

// ---------- embedded attachments ----------
export function attachments(ctx: EngineContext): AttachmentInfo[] {
  const doc = ctx.d();
  let files: Record<string, mupdf.PDFObject>;
  try {
    files = doc.getEmbeddedFiles();
  } catch {
    return [];
  }
  const out: AttachmentInfo[] = [];
  for (const [key, ref] of Object.entries(files)) {
    let filename = key;
    let mimetype = "application/octet-stream";
    let size = 0;
    try {
      const params = doc.getFilespecParams(ref);
      if (params.filename) filename = params.filename;
      if (params.mimetype) mimetype = params.mimetype;
    } catch {
      /* fallback below */
    }
    try {
      const buf = doc.getEmbeddedFileContents(ref);
      if (buf) {
        size = buf.getLength();
        buf.destroy();
      }
    } catch {
      /* unknown size */
    }
    out.push({ key, filename, mimetype, size });
  }
  return out.sort((a, b) => a.filename.localeCompare(b.filename, "pt-BR"));
}

export function getAttachmentData(ctx: EngineContext, key: string): Uint8Array {
  const doc = ctx.d();
  const files = doc.getEmbeddedFiles();
  const ref = files[key];
  if (!ref) throw new Error(ctx.t("engine.attachmentNotFound", { key }));
  const buf = doc.getEmbeddedFileContents(ref);
  if (!buf) throw new Error(ctx.t("engine.attachmentUnreadable", { key }));
  const bytes = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  return bytes;
}

export function addAttachment(
  ctx: EngineContext,
  filename: string,
  bytes: Uint8Array,
  mimetype = "application/octet-stream",
): DocInfo {
  const cleanName = filename.trim() || ctx.t("engine.attachmentName");
  ctx.op("Attach file", () => {
    const doc = ctx.d();
    const efDict = doc.newDictionary();
    efDict.put("Type", doc.newName("EmbeddedFile"));
    efDict.put("Subtype", doc.newName(mimetype));
    const params = doc.newDictionary();
    params.put("Size", bytes.length);
    efDict.put("Params", params);
    const efRef = doc.addStream(bytes, efDict);

    const ef = doc.newDictionary();
    ef.put("F", efRef);
    ef.put("UF", efRef);
    const fs = doc.newDictionary();
    fs.put("Type", doc.newName("Filespec"));
    fs.put("F", doc.newString(cleanName));
    fs.put("UF", pdfUnicodeString(doc, cleanName));
    fs.put("EF", ef);
    const fsRef = doc.addObject(fs);
    doc.insertEmbeddedFile(cleanName, fsRef);
  });
  return ctx.engine.info();
}

export function deleteAttachment(ctx: EngineContext, key: string): DocInfo {
  ctx.op("Remove attachment", () => {
    ctx.d().deleteEmbeddedFile(key);
  });
  return ctx.engine.info();
}

// ---------- layers (OCG) ----------
export function layers(ctx: EngineContext): LayerInfo[] {
  const doc = ctx.d();
  let n = 0;
  try {
    n = doc.countLayers();
  } catch {
    return [];
  }
  const out: LayerInfo[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      index: i,
      name: doc.getLayerName(i) || ctx.t("engine.layer", { n: i + 1 }),
      visible: doc.isLayerVisible(i),
    });
  }
  return out;
}

export function setLayerVisibility(ctx: EngineContext, index: number, visible: boolean): LayerInfo[] {
  const doc = ctx.d();
  const n = doc.countLayers();
  if (index >= 0 && index < n) doc.setLayerVisible(index, visible);
  return ctx.engine.layers();
}

// ---------- automatic links and bookmarks ----------
export function links(ctx: EngineContext, index: number): LinkInfo[] {
  const doc = ctx.d();
  const n = doc.countPages();
  const page = doc.loadPage(index);
  const out: LinkInfo[] = [];
  try {
    const list = page.getLinks();
    list.forEach((l, i) => {
      const uri = l.getURI() || "";
      const isExternal = /^(https?:|mailto:)/i.test(uri);
      let targetPage = -1;
      if (!isExternal && uri) {
        try {
          const p = doc.resolveLink(uri);
          if (typeof p === "number" && p >= 0 && p < n) targetPage = p;
        } catch {
          /* invalid internal destination */
        }
      }
      out.push({ index: i, rect: l.getBounds() as Rect, uri, isExternal, targetPage });
    });
  } finally {
    page.destroy();
  }
  return out;
}

export function addLink(
  ctx: EngineContext,
  index: number,
  rect: Rect,
  target: { page: number } | { uri: string },
): DocInfo {
  const doc = ctx.d();
  const n = doc.countPages();
  let uri: string;
  if ("uri" in target) {
    const u = target.uri.trim();
    if (!/^(https?:\/\/|mailto:)/i.test(u)) throw new Error(ctx.t("engine.badLink"));
    uri = u;
  } else {
    const p = Math.max(0, Math.min(n - 1, Math.floor(target.page)));
    try {
      uri = doc.formatLinkURI(new mupdf.LinkDestination(0, p, "Fit"));
    } catch {
      uri = `#page=${p + 1}`;
    }
  }
  ctx.op("Insert link", () => {
    const page = doc.loadPage(index);
    page.createLink(rect, uri);
    page.destroy();
  });
  return ctx.engine.info();
}

export function deleteLink(ctx: EngineContext, index: number, linkIndex: number): DocInfo {
  ctx.op("Delete link", () => {
    const page = ctx.d().loadPage(index);
    const list = page.getLinks();
    if (linkIndex >= 0 && linkIndex < list.length) page.deleteLink(list[linkIndex]);
    page.destroy();
  });
  return ctx.engine.info();
}

/** Makes the bookmark tree automatically from the headings detected in the text. */
export function autoOutline(ctx: EngineContext): { count: number; info: DocInfo } {
  const n = ctx.d().countPages();
  const pages: TextBlock[][] = [];
  for (let i = 0; i < n; i++) pages.push(ctx.engine.pageText(i));
  const nodes = detectHeadingOutline(pages);
  const countNodes = (list: OutlineNode[]): number => list.reduce((s, x) => s + 1 + countNodes(x.children), 0);
  const count = countNodes(nodes);
  if (count > 0) ctx.engine.setOutline(nodes);
  return { count, info: ctx.engine.info() };
}

/** Writes the bookmark tree (Outlines) to the document. Can be undone. */
export function setOutline(ctx: EngineContext, nodes: OutlineNode[]): DocInfo {
  ctx.op("Edit bookmarks", () => {
    const doc = ctx.d();
    const root = doc.getTrailer().get("Root").resolve();
    if (!nodes.length) {
      root.delete("Outlines");
      return;
    }
    const pageCount = doc.countPages();
    const outRootDict = doc.newDictionary();
    outRootDict.put("Type", doc.newName("Outlines"));
    const outRootRef = doc.addObject(outRootDict);

    const buildLevel = (
      items: OutlineNode[],
      parentRef: mupdf.PDFObject,
    ): { first: mupdf.PDFObject; last: mupdf.PDFObject; count: number } | null => {
      if (!items.length) return null;
      const refs: mupdf.PDFObject[] = [];
      const dicts: mupdf.PDFObject[] = [];
      let total = 0;
      for (const item of items) {
        const d = doc.newDictionary();
        d.put("Title", pdfUnicodeString(doc, item.title || ctx.t("engine.untitled")));
        d.put("Parent", parentRef);
        const pIdx = Math.max(0, Math.min(pageCount - 1, item.page));
        if (item.page >= 0 && pageCount > 0) {
          const dest = doc.newArray();
          dest.push(doc.findPage(pIdx));
          dest.push(doc.newName("Fit"));
          d.put("Dest", dest);
        }
        const ref = doc.addObject(d);
        refs.push(ref);
        dicts.push(d);
        total++;
        if (item.children?.length) {
          const sub = buildLevel(item.children, ref);
          if (sub) {
            d.put("First", sub.first);
            d.put("Last", sub.last);
            d.put("Count", sub.count);
            total += sub.count;
          }
        }
      }
      for (let i = 0; i < refs.length; i++) {
        if (i > 0) dicts[i].put("Prev", refs[i - 1]);
        if (i + 1 < refs.length) dicts[i].put("Next", refs[i + 1]);
      }
      return { first: refs[0], last: refs[refs.length - 1], count: total };
    };

    const top = buildLevel(nodes, outRootRef);
    if (top) {
      outRootDict.put("First", top.first);
      outRootDict.put("Last", top.last);
      outRootDict.put("Count", top.count);
      root.put("Outlines", outRootRef);
    } else {
      root.delete("Outlines");
    }
  });
  return ctx.engine.info();
}
