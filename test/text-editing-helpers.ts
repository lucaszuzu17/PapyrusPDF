import { mupdf, type PdfEngine } from "../src/engine/core.ts";

export const allText = (e: PdfEngine, page = 0) =>
  e
    .pageText(page)
    .flatMap((b) => b.lines.map((l) => l.text))
    .join("\n");

export function fontRuns(bytes: Uint8Array, page = 0): string {
  const d = mupdf.Document.openDocument(bytes, "application/pdf");
  const st = d.loadPage(page).toStructuredText("preserve-whitespace");
  let cur = "",
    t = "";
  st.walk({
    onChar(c, _o, f) {
      if (f.getName() !== cur) {
        cur = f.getName();
        t += `[${cur}]`;
      }
      t += c;
    },
    endLine() {
      t += "\n";
    },
  });
  st.destroy();
  d.destroy();
  return t;
}
