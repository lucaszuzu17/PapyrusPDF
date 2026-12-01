import { fontStyle } from "./fontname.ts";
import type { OutlineNode, TextBlock, TextLine } from "./types.ts";

// ---------- automatic creation of bookmarks (outline) ----------

const HEADING_PREFIX_RE =
  /^(?:cap[ií]tulo|se[çc][ãa]o|parte|anexo|ap[êe]ndice|art\.?\s*\d+|t[ií]tulo|\d+(?:\.\d+){0,3}[.)]?\s+\S)/i;

/** Detects likely headings by font size and weight and builds a bookmark tree. */
export function detectHeadingOutline(pages: TextBlock[][]): OutlineNode[] {
  const sizeWeights = new Map<number, number>();
  const allLines: { page: number; line: TextLine; bold: boolean }[] = [];

  pages.forEach((blocks, page) => {
    for (const b of blocks) {
      for (const l of b.lines) {
        const clean = l.text.replace(/\s+/g, " ").trim();
        if (!clean) continue;
        const rounded = Math.round(l.size * 2) / 2;
        sizeWeights.set(rounded, (sizeWeights.get(rounded) ?? 0) + clean.length);
        allLines.push({ page, line: l, bold: fontStyle(l.font).bold });
      }
    }
  });

  if (!allLines.length) return [];

  // Predominant size of the body text (mode weighted by characters)
  let bodySize = 10;
  let bestWeight = -1;
  for (const [sz, w] of sizeWeights) {
    if (w > bestWeight) {
      bestWeight = w;
      bodySize = sz;
    }
  }

  interface Candidate {
    page: number;
    title: string;
    size: number;
    bold: boolean;
    y: number;
  }
  const cands: Candidate[] = [];
  const seenKey = new Set<string>();

  for (const { page, line, bold } of allLines) {
    const title = line.text.replace(/\s+/g, " ").trim();
    if (title.length < 3 || title.length > 110) continue;
    if (/^\d+$/.test(title) || /^p[áa]gina\s+\d+/i.test(title)) continue;
    if (/[;,.]$/.test(title) && title.length > 55) continue;

    const bigger = line.size >= bodySize * 1.18;
    const numberedBold = bold && line.size >= bodySize * 0.98 && HEADING_PREFIX_RE.test(title);
    const shortBoldUpper =
      bold &&
      line.size >= bodySize * 1.05 &&
      title.length <= 65 &&
      title === title.toLocaleUpperCase("pt-BR") &&
      /[A-ZÀ-Ý]{3}/.test(title);
    if (!bigger && !numberedBold && !shortBoldUpper) continue;

    const key = `${page}:${title.toLowerCase()}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    cands.push({ page, title, size: Math.round(line.size * 2) / 2, bold, y: line.bbox[1] });
  }

  if (!cands.length) return [];

  // Removes texts repeated at the top/bottom of 3+ pages (recurring headers)
  const titleFreq = new Map<string, number>();
  for (const c of cands) titleFreq.set(c.title.toLowerCase(), (titleFreq.get(c.title.toLowerCase()) ?? 0) + 1);
  const filtered = cands.filter(
    (c) => pages.length < 3 || (titleFreq.get(c.title.toLowerCase()) ?? 0) < Math.max(3, Math.ceil(pages.length * 0.6)),
  );
  if (!filtered.length) return [];

  // Groups levels: largest size = level 1, smaller ones = level 2
  const distinctSizes = [...new Set(filtered.map((c) => c.size))].sort((a, b) => b - a);
  const topThreshold = distinctSizes.length > 1 ? distinctSizes[0] - 0.5 : 0;

  const root: OutlineNode[] = [];
  let lastH1: OutlineNode | null = null;
  for (const c of filtered.slice(0, 200)) {
    const node: OutlineNode = { title: c.title, page: c.page, children: [] };
    const isH1 = distinctSizes.length === 1 || c.size >= topThreshold;
    if (isH1 || !lastH1) {
      root.push(node);
      lastH1 = node;
    } else {
      lastH1.children.push(node);
    }
  }
  return root;
}
