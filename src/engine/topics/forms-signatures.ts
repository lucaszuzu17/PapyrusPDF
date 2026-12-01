import type { EngineContext } from "../context.ts";
import { addFormField, detectCandidateFields, removeFormField } from "../forms.ts";
import { startsWithBytes } from "../save-options.ts";
import { verifyPdfSignatures } from "../sign-verify.ts";
import { inspectPfx, signPdfBytes } from "../sign.ts";
import type {
  CreateFieldSpec,
  DigitalSignOptions,
  DocInfo,
  FieldInfo,
  PfxCertInfo,
  Rect,
  SignatureVerifyInfo,
} from "../types.ts";
import { appendedBytes } from "./save.ts";

// ---------- forms ----------
export function fields(ctx: EngineContext, index: number): FieldInfo[] {
  const page = ctx.d().loadPage(index);
  const out = page.getWidgets().map((w) => ({
    id: w.getObject().asIndirect(),
    type: w.getFieldType(),
    name: w.getName(),
    value: w.getValue(),
    options: w.isChoice() ? w.getOptions() : [],
    rect: w.getRect() as Rect,
    readOnly: w.isReadOnly(),
    multiline: w.isText() && w.isMultiline(),
  }));
  page.destroy();
  return out;
}

export function setField(ctx: EngineContext, index: number, id: number, value: string | boolean): DocInfo {
  ctx.op("Fill in field", () => {
    const page = ctx.d().loadPage(index);
    const w = page.getWidgets().find((x) => x.getObject().asIndirect() === id);
    if (w) {
      if (w.isText()) w.setTextValue(String(value));
      else if (w.isChoice()) w.setChoiceValue(String(value));
      else if (w.isCheckbox() || w.isRadioButton()) {
        const on = w.getValue() !== "Off" && w.getValue() !== "";
        if (on !== Boolean(value)) w.toggle();
      }
      w.update();
    }
    page.destroy();
  });
  return ctx.engine.info();
}

/** Creates an interactive form field (text, check box, list or signature). */
export function createField(ctx: EngineContext, spec: CreateFieldSpec): { id: number; info: DocInfo } {
  let id = 0;
  ctx.op("Create form field", () => {
    id = addFormField(ctx.d(), spec, ctx.lang);
  });
  return { id, info: ctx.engine.info() };
}

/** Removes a form field from the page and from the AcroForm. */
export function deleteField(ctx: EngineContext, pageIndex: number, id: number): DocInfo {
  ctx.op("Remove form field", () => {
    removeFormField(ctx.d(), pageIndex, id);
  });
  return ctx.engine.info();
}

/** Automatically detects and creates form fields (lines, [ ] boxes and labels with :) on the page. */
export function autoDetectFields(ctx: EngineContext, pageIndex: number): { created: number; info: DocInfo } {
  const page = ctx.d().loadPage(pageIndex);
  const bounds = page.getBounds() as Rect;
  page.destroy();
  const existing = ctx.engine.fields(pageIndex).map((f) => f.rect);
  const blocks = ctx.engine.pageText(pageIndex);
  const specs = detectCandidateFields(pageIndex, bounds, blocks, existing, ctx.lang);
  if (specs.length) {
    ctx.op("Detect form fields", () => {
      for (const s of specs) addFormField(ctx.d(), s, ctx.lang);
    });
  }
  return { created: specs.length, info: ctx.engine.info() };
}

// ---------- cryptographic digital signature (ICP-Brasil A1 .pfx/.p12) ----------
export function inspectCertificate(ctx: EngineContext, pfxBytes: Uint8Array, password: string): PfxCertInfo {
  return inspectPfx(pfxBytes, password, ctx.lang);
}

/** Makes a digitally signed copy with an A1 certificate (.pfx/.p12) in the adbe.pkcs7.detached standard. */
export function signDigital(ctx: EngineContext, opts: DigitalSignOptions): { bytes: Uint8Array; cert: PfxCertInfo } {
  // A signed document that can still append gets the new signature appended, so its earlier
  // signatures stay valid; otherwise (unsigned, or already being rewritten) it is signed as before.
  if (ctx.engine.saveMode() === "incremental") {
    const base = appendedBytes(ctx);
    const out = signPdfBytes(base, opts, ctx.password, true, ctx.lang);
    if (startsWithBytes(out.bytes, base)) return out;
    ctx.incrementalFailed = true;
    throw new Error(ctx.t("engine.incrementalSaveFailed"));
  }
  const current = ctx.engine.peekBytes();
  return signPdfBytes(current, opts, ctx.password, false, ctx.lang);
}

/**
 * Verifies offline every PKCS#7/CMS digital signature in the given bytes (the file on disk). Without
 * bytes it uses the bytes the document was opened from or last saved as, never re-serialised bytes,
 * which would always fail the check. Those are kept for signed documents of any size; a document
 * with no signature field and no kept bytes has no signatures to check.
 */
export function verifySignatures(ctx: EngineContext, rawBytes?: Uint8Array): SignatureVerifyInfo[] {
  const bytes = rawBytes ?? ctx.diskBytes ?? ctx.baselineBytes;
  if (!bytes) {
    ctx.d(); // no document open: report it as before
    return [];
  }
  return verifyPdfSignatures(bytes, ctx.password, ctx.lang);
}
