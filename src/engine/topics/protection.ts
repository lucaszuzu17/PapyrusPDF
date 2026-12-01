import * as mupdf from "mupdf";
import { formatDate } from "../../shared/i18n.ts";
import { randomPassword } from "../../shared/random-password.ts";
import { n3 } from "../content.ts";
import type { EngineContext } from "../context.ts";
// core.ts imports this module back. The circle is safe: PdfEngine is used only when a function below is called,
// long after both modules have finished loading, and core.ts reads nothing from here while it loads.
import { PdfEngine } from "../core.ts";
import type { ProtectOptions } from "../engine-types.ts";
import { SAVE_OPTIONS } from "../save-options.ts";
import { scratch, serialize } from "./save.ts";

/**
 * Copy protected by a password. The open password is optional; the permissions
 * hold when there is an owner password (made automatically if missing).
 */
export function exportProtected(ctx: EngineContext, opts: ProtectOptions): Uint8Array {
  for (const p of [opts.userPassword, opts.ownerPassword]) {
    if (p && /[,=]/.test(p)) throw new Error(ctx.t("engine.passwordChars"));
  }
  // Never the same as the open password: whoever opens with it would be "owner" and the restrictions would not hold.
  const owner = opts.ownerPassword && opts.ownerPassword !== opts.userPassword ? opts.ownerPassword : randomPassword();
  const perm = opts.permissions;
  let P = 0xfffff0c0; // reserved bits switched on (PDF 1.7, table 22)
  if (perm.print) P |= 4 | 2048;
  if (perm.edit) P |= 8 | 1024;
  if (perm.copy) P |= 16 | 512;
  if (perm.annotate) P |= 32 | 256;
  const pSigned = P | 0; // signed 32-bit integer
  let base = serialize(ctx);
  if (opts.recipient?.trim() || opts.imageOnly)
    base = recipientCopy(ctx, base, opts.recipient?.trim() ?? "", opts.imageOnly ?? 0);
  const src = scratch(ctx, base);
  let o = `${SAVE_OPTIONS},encrypt=aes-256,owner-password=${owner},permissions=${pSigned}`;
  if (opts.userPassword) o += `,user-password=${opts.userPassword}`;
  const buf = src.saveToBuffer(o);
  const out = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  src.destroy();
  return out;
}

/**
 * Bytes of a copy with the recipient's name (watermark in the middle and footer on every page)
 * and/or with the pages turned into images (`imageOnly` = resolution in dpi). The open document does not change.
 */
function recipientCopy(ctx: EngineContext, bytes: Uint8Array, recipient: string, imageOnly: number): Uint8Array {
  const tmp = new PdfEngine({ lang: ctx.lang });
  try {
    tmp.open(bytes, ctx.title, ctx.password);
    if (recipient) {
      const date = formatDate(new Date(), ctx.lang);
      const mark = ctx.t("engine.copyMark", { name: recipient }).slice(0, 80);
      tmp.addWatermark({ text: mark, opacity: 0.13, removable: false });
      tmp.addHeaderFooter({
        items: [{ pos: "bc", text: ctx.t("engine.copyNotice", { name: recipient, date }) }],
        size: 7,
        margin: 14,
        color: [0.45, 0.45, 0.45],
      });
    }
    return imageOnly ? tmp.rasterize(imageOnly) : tmp.save();
  } finally {
    tmp.close();
  }
}

/**
 * New PDF in which each page is an image (JPEG) of the original page, of the same size.
 * Text, annotations and fields become part of the image: the text cannot be copied, searched or edited.
 */
export function rasterize(ctx: EngineContext, dpi = 150): Uint8Array {
  const src = ctx.d();
  const out = new mupdf.PDFDocument();
  const n = src.countPages();
  for (let i = 0; i < n; i++) {
    const page = src.loadPage(i);
    const [x0, y0, x1, y1] = page.getBounds();
    const pix = page.toPixmap(mupdf.Matrix.scale(dpi / 72, dpi / 72), mupdf.ColorSpace.DeviceRGB, false, true);
    const jpg = pix.asJPEG(85);
    pix.destroy();
    page.destroy();
    const img = new mupdf.Image(jpg);
    const w = x1 - x0,
      h = y1 - y0;
    const res = out.newDictionary();
    const xo = out.newDictionary();
    xo.put("Im0", out.addImage(img));
    res.put("XObject", xo);
    out.insertPage(-1, out.addPage([0, 0, w, h], 0, res, `q ${n3(w)} 0 0 ${n3(h)} 0 0 cm /Im0 Do Q`));
    img.destroy();
  }
  const title = src.getMetaData("info:Title");
  if (title) out.setMetaData("info:Title", title);
  const buf = out.saveToBuffer(SAVE_OPTIONS);
  const bytes = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  out.destroy();
  return bytes;
}

/** Copy with no password and no restrictions (the document must be unlocked). */
export function exportUnprotected(ctx: EngineContext): Uint8Array {
  const src = scratch(ctx, serialize(ctx));
  const buf = src.saveToBuffer(`${SAVE_OPTIONS},encrypt=none`);
  const out = new Uint8Array(buf.asUint8Array());
  buf.destroy();
  src.destroy();
  return out;
}
