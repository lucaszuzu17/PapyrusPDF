import * as mupdf from "mupdf";

// "objstms" keeps the objects in compressed streams: without it, PDFs from Word/Chrome grow several times when saved.
export const SAVE_OPTIONS = "garbage,compress,objstms";

// Appends the changes after the bytes the document was opened from. No garbage, compress or objstms:
// those renumber and repack the objects, which rewrites the bytes a digital signature covers.
export const INCREMENTAL_OPTIONS = "incremental";

let incrementalProbeResult: boolean | null = null;

/**
 * Can this `mupdf` build append changes to a PDF (an incremental save)? Found once per process: a tiny
 * PDF is opened, changed and saved incrementally, and the output must start with the opened bytes.
 */
export function probeIncrementalSave(): boolean {
  if (incrementalProbeResult === null) incrementalProbeResult = runIncrementalProbe();
  return incrementalProbeResult;
}

function runIncrementalProbe(): boolean {
  let source: mupdf.PDFDocument | null = null;
  let reopened: mupdf.PDFDocument | null = null;
  try {
    source = new mupdf.PDFDocument();
    source.insertPage(-1, source.addPage([0, 0, 100, 100], 0, {}, ""));
    const first = source.saveToBuffer("");
    const opened = new Uint8Array(first.asUint8Array());
    first.destroy();
    reopened = mupdf.Document.openDocument(opened, "application/pdf").asPDF();
    if (!reopened) return false;
    reopened.setMetaData("info:Title", "incremental probe");
    const second = reopened.saveToBuffer(INCREMENTAL_OPTIONS);
    const appended = new Uint8Array(second.asUint8Array());
    second.destroy();
    return appended.length > opened.length && startsWithBytes(appended, opened);
  } catch {
    // This build cannot append: every save of a signed document rewrites it (and warns first).
    return false;
  } finally {
    reopened?.destroy();
    source?.destroy();
  }
}

export function startsWithBytes(bytes: Uint8Array, prefix: Uint8Array): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if (bytes[i] !== prefix[i]) return false;
  return true;
}
