import type * as mupdf from "mupdf";
import { type I18nKey, translate, type UiLang } from "../shared/i18n.ts";
import type { PdfEngine } from "./core.ts";
import type { FontProvider } from "./engine-types.ts";
import { probeIncrementalSave } from "./save-options.ts";
import type { Type3FontInfo } from "./type3.ts";
import type { Type3Recovered } from "./type3-recovery.ts";

/**
 * The state of one `PdfEngine`, shared with the topic modules. Internal to the engine: nothing outside
 * src/engine uses it. `engine` is the engine itself, so that a call from one action to another goes
 * through the same methods (and the same tracking of rewriting actions) as a call from outside.
 */
export class EngineContext {
  readonly engine: PdfEngine;
  doc: mupdf.PDFDocument | null = null;
  title = "";
  password = ""; // password used to open (to reopen after saving)
  modified = false; // changes since the last "Save"
  pending: { doc: mupdf.PDFDocument; title: string; bytes: Uint8Array } | null = null; // waiting for the open password
  encrypted = false; // has an open password and/or restrictions
  fontRefs = new Map<string, mupdf.PDFObject>();
  gsRefs = new Map<string, mupdf.PDFObject>();
  sysFonts = new Map<string, { font: mupdf.Font; ref: mupdf.PDFObject; label: string }>();
  type3Info = new Map<number, Type3FontInfo>();
  type3Cache = new Map<string, Type3Recovered>();
  readonly fontProvider: FontProvider | null;
  // History of snapshots across "Save" (Ctrl+Z survives saving, limited to ~40 MB)
  baselineBytes: Uint8Array | null = null;
  saveUndoStack: Uint8Array[] = [];
  saveRedoStack: Uint8Array[] = [];
  readonly rewrittenSnapshots = new WeakSet<Uint8Array>(); // the ones of a signed document that could not append
  // Digital signatures (ADR-006): a signed document is saved by appending its changes.
  signed = false; // the open document has at least one signature
  needsFullRewrite = false; // a rewriting action ran on the signed document since it was opened or saved
  incrementalFailed = false; // MuPDF could not append to this particular file
  incrementalAvailable: boolean | null = null; // this mupdf build can append (asked once)
  readonly incrementalProbe: () => boolean;
  // Kept for signed documents only, at any size: the bytes the open document was read from (an
  // incremental save must start with them) and the bytes opened or last saved (what is on disk).
  appendBase: Uint8Array | null = null;
  diskBytes: Uint8Array | null = null;
  lang: UiLang; // of the messages and of the text written into documents (ADR-009)
  // Monotonic cache-invalidation counters for this engine instance.
  docGen = 0; // bumped on open/reopen/unlock/close
  contentRev = 0; // bumped on any content/structure mutation, undo, or redo
  layerRev = 0; // bumped on OCG layer visibility toggles (not an undoable edit)

  constructor(engine: PdfEngine, opts: { fonts?: FontProvider; incrementalProbe?: () => boolean; lang?: UiLang }) {
    this.engine = engine;
    this.fontProvider = opts.fonts ?? null;
    this.incrementalProbe = opts.incrementalProbe ?? probeIncrementalSave;
    this.lang = opts.lang ?? "pt";
  }

  /** A text of the app in the engine's language. */
  t(key: I18nKey, vars?: Record<string, string | number>): string {
    return translate(this.lang, key, vars);
  }

  /** Undo may have deleted the font/transparency objects created before: reuse none of them. */
  forgetRefs(): void {
    this.fontRefs.clear();
    this.gsRefs.clear();
    for (const f of this.sysFonts.values()) f.font.destroy();
    this.sysFonts.clear();
    this.contentRev++;
  }

  bumpDocGen(): number {
    this.docGen++;
    this.contentRev = 0;
    this.layerRev = 0;
    return this.docGen;
  }

  bumpContentRev(): number {
    return ++this.contentRev;
  }

  bumpLayerRev(): number {
    return ++this.layerRev;
  }

  revisionState(): { docGen: number; contentRev: number; layerRev: number } {
    return { docGen: this.docGen, contentRev: this.contentRev, layerRev: this.layerRev };
  }

  // ---------- internals ----------

  d(): mupdf.PDFDocument {
    if (!this.doc) throw new Error(this.t("engine.noDocument"));
    return this.doc;
  }

  op(name: string, fn: () => void): void {
    const doc = this.d();
    doc.beginOperation(name);
    try {
      fn();
      doc.endOperation();
      this.modified = true;
      this.contentRev++;
      this.saveRedoStack = [];
    } catch (e) {
      doc.abandonOperation();
      this.forgetRefs();
      throw e;
    }
  }
}
