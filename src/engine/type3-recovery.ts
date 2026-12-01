import * as mupdf from "mupdf";
import type { OcrWord, Recognizer } from "./core.ts";
import type { Type3FontInfo } from "./type3.ts";

export interface Type3Recovered {
  fingerprint: string;
  codeToChar: Map<number, string>;
  boldCodes: Set<number>;
  emptyCodes: Set<number>;
}

interface RawType3Line {
  size: number;
  chars: { code: number; isEmpty: boolean; originX: number }[];
}

interface SyntheticChar {
  code: number;
  x: number;
  visX0: number;
  visX1: number;
}

interface SyntheticLine {
  yBaseline: number;
  chars: SyntheticChar[];
}

/**
 * Recognises the `code → Unicode` mapping (and which codes are bold) of a Type 3 font
 * without `/ToUnicode`, by building a clean synthetic sheet (no borders or images) with the lines
 * that use the font and voting each code by majority among all its occurrences.
 */
export async function recoverType3Font(
  doc: mupdf.PDFDocument,
  info: Type3FontInfo,
  recognize: Recognizer,
  existing?: Type3Recovered,
): Promise<Type3Recovered> {
  const codeToChar = new Map<number, string>(existing?.codeToChar);
  const boldCodes = new Set<number>(existing?.boldCodes);
  const emptyCodes = new Set<number>(info.emptyCodes);

  // Collects lines of every page that uses this Type 3 font (up to 80 distinct lines are enough to cover every code).
  const rawLines: RawType3Line[] = [];
  const seenCodes = new Set<number>();
  const targetName = `Type3 (${info.objNum} 0 R)`;
  const pageCount = doc.countPages();

  for (let pi = 0; pi < pageCount && rawLines.length < 160; pi++) {
    const page = doc.loadPage(pi);
    const st = page.toStructuredText("preserve-whitespace");
    let cur: RawType3Line | null = null;
    st.walk({
      beginLine() {
        cur = { size: 0, chars: [] };
      },
      onChar(c, origin, font, size) {
        if (!cur || font.getName() !== targetName) return;
        const cp = c.codePointAt(0) ?? 0;
        const isEmpty = cp === 0xfffd || emptyCodes.has(cp) || !info.codeToGlyphName.has(cp);
        if (!cur.size) cur.size = size;
        cur.chars.push({ code: cp, isEmpty, originX: origin[0] });
        if (!isEmpty) seenCodes.add(cp);
      },
      endLine() {
        if (!cur) return;
        while (cur.chars.length && cur.chars[0].isEmpty) cur.chars.shift();
        while (cur.chars.length && cur.chars[cur.chars.length - 1].isEmpty) cur.chars.pop();
        if (cur.chars.some((ch) => !ch.isEmpty)) rawLines.push(cur);
        cur = null;
      },
    });
    st.destroy();
    page.destroy();
  }

  // If every code was already in the cache, there is nothing to recognise.
  const unresolvedBefore = [...seenCodes].filter((c) => !codeToChar.has(c));
  if (!unresolvedBefore.length || !rawLines.length) {
    return { fingerprint: info.fingerprint, codeToChar, boldCodes, emptyCodes };
  }

  // If there are many lines, prefer those that cover codes still unknown + a sample for the voting.
  const selectedLines: RawType3Line[] = [];
  const covered = new Map<number, number>();
  for (const ln of rawLines) {
    const codes = ln.chars.filter((c) => !c.isEmpty).map((c) => c.code);
    const needed = codes.some((c) => (covered.get(c) ?? 0) < 4);
    if (needed || selectedLines.length < 70) {
      selectedLines.push(ln);
      for (const c of codes) covered.set(c, (covered.get(c) ?? 0) + 1);
      if (selectedLines.length >= 120) break;
    }
  }

  // Builds a clean temporary PDF with the lines at 18pt over a pure white background.
  const fontSize = 18;
  const lineGap = 32;
  const marginX = 36;
  const marginY = 36;
  let maxLineW = 400;
  const layout: SyntheticLine[] = [];

  for (let i = 0; i < selectedLines.length; i++) {
    const ln = selectedLines[i];
    const scale = fontSize / Math.max(1, ln.size);
    const xStart = ln.chars[0].originX;
    const chars: SyntheticChar[] = [];
    const yBaseline = marginY + (i + 1) * lineGap;
    for (const ch of ln.chars) {
      if (ch.isEmpty) continue;
      const x = marginX + (ch.originX - xStart) * scale;
      const gname = info.codeToGlyphName.get(ch.code);
      const gb = gname ? info.glyphBoxes.get(gname) : undefined;
      const visX0 = x + (gb && !gb.empty ? gb.minX * fontSize : 0);
      const visX1 = x + (gb && !gb.empty ? gb.maxX * fontSize : fontSize * 0.5);
      chars.push({ code: ch.code, x, visX0, visX1 });
      if (visX1 + marginX > maxLineW) maxLineW = visX1 + marginX;
    }
    if (chars.length) layout.push({ yBaseline, chars });
  }

  const synH = marginY * 2 + (layout.length + 1) * lineGap;
  const synW = Math.ceil(maxLineW);
  const dpi = 200;
  const dpiScale = dpi / 72;

  const scratch = new mupdf.PDFDocument();
  let png: Uint8Array;
  let pixW = 0,
    pixH = 0;
  let pixBytes: Uint8Array;
  try {
    const grafted = scratch.graftObject(info.ref);
    let ops = `0 0 0 rg\nBT\n/F0 ${fontSize} Tf\n`;
    for (const ll of layout) {
      const pdfY = synH - ll.yBaseline;
      for (const ch of ll.chars) {
        const hex = ch.code.toString(16).padStart(2, "0");
        ops += `1 0 0 1 ${ch.x.toFixed(2)} ${pdfY.toFixed(2)} Tm <${hex}> Tj\n`;
      }
    }
    ops += "ET\n";
    const res = scratch.newDictionary();
    const fdict = scratch.newDictionary();
    fdict.put("F0", grafted);
    res.put("Font", fdict);
    scratch.insertPage(-1, scratch.addPage([0, 0, synW, synH], 0, res, ops));
    const sp = scratch.loadPage(0);
    const pix = sp.toPixmap(mupdf.Matrix.scale(dpiScale, dpiScale), mupdf.ColorSpace.DeviceRGB, false, true);
    pixW = pix.getWidth();
    pixH = pix.getHeight();
    pixBytes = new Uint8Array(pix.getPixels());
    png = new Uint8Array(pix.asPNG());
    pix.destroy();
    sp.destroy();
  } finally {
    scratch.destroy();
  }

  // Estimates which codes are bold by measuring the thickness of the vertical stem in the rendered sheet.
  detectBoldCodes(layout, pixBytes, pixW, pixH, fontSize, dpiScale, boldCodes);

  // Pass 1: OCR on the clean sheet + voting per code (exact words weigh a lot; symbols serve as support).
  const words = await recognize(png);
  const votes = new Map<number, Map<string, number>>();
  const strongCodes = new Set<number>();
  const addVote = (code: number, ch: string, weight: number, strong: boolean) => {
    if (!ch || [...ch].length !== 1 || ch === "\uFFFD") return;
    let m = votes.get(code);
    if (!m) {
      m = new Map();
      votes.set(code, m);
    }
    m.set(ch, (m.get(ch) ?? 0) + weight);
    if (strong) strongCodes.add(code);
  };

  for (const w of words) {
    const wyMid = (w.bbox[1] + w.bbox[3]) / 2 / dpiScale;
    let best = -1,
      bestD = Infinity;
    for (let i = 0; i < layout.length; i++) {
      const d = Math.abs(wyMid - (layout[i].yBaseline - fontSize * 0.35));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0 || bestD >= lineGap * 0.45) continue;
    const ll = layout[best];
    const wx0 = w.bbox[0] / dpiScale,
      wx1 = w.bbox[2] / dpiScale;
    const chars = ll.chars.filter((c) => {
      const cx = (c.visX0 + c.visX1) / 2;
      return cx >= wx0 - 1.5 && cx <= wx1 + 1.5;
    });
    const wChars = [...w.text];
    const conf = w.confidence ?? 60;
    if (conf >= 45 && chars.length === wChars.length) {
      for (let k = 0; k < chars.length; k++) {
        const symConf = w.symbols?.[k]?.confidence ?? conf;
        addVote(chars[k].code, wChars[k], symConf >= 70 ? 4 : 2, symConf >= 75);
      }
    } else if (w.symbols?.length) {
      for (const sym of w.symbols) {
        if (!sym.text || [...sym.text].length !== 1) continue;
        const sxMid = (sym.bbox[0] + sym.bbox[2]) / 2 / dpiScale;
        let bc: SyntheticChar | null = null,
          bd = Infinity;
        for (const c of ll.chars) {
          const cx = (c.visX0 + c.visX1) / 2;
          const d = Math.abs(sxMid - cx);
          if (d < bd) {
            bd = d;
            bc = c;
          }
        }
        if (bc && bd < fontSize * 0.4) {
          addVote(bc.code, sym.text, sym.confidence >= 80 ? 2 : 1, sym.confidence >= 85);
        }
      }
    }
  }

  for (const [code, m] of votes) {
    const sorted = [...m.entries()].sort((a, b) => b[1] - a[1]);
    codeToChar.set(code, sorted[0][0]);
  }

  // Detects suspicious collisions: a rare code (<=2 occurrences) that fell on the same letter as another code
  // that is far more frequent and of the same weight (e.g. "@" read as "G" in an e-mail all in capitals).
  const seenCounts = new Map<number, number>();
  for (const ll of layout) for (const ch of ll.chars) seenCounts.set(ch.code, (seenCounts.get(ch.code) ?? 0) + 1);
  const topByCharWeight = new Map<string, { code: number; weight: number }>();
  for (const [code, ch] of codeToChar) {
    const key = `${ch}|${boldCodes.has(code) ? "B" : "R"}`;
    const w = votes.get(code)?.get(ch) ?? 0;
    const prev = topByCharWeight.get(key);
    if (!prev || w > prev.weight) topByCharWeight.set(key, { code, weight: w });
  }
  const collisions = new Set<number>();
  for (const [code, ch] of codeToChar) {
    if ((seenCounts.get(code) ?? 0) > 2) continue;
    const key = `${ch}|${boldCodes.has(code) ? "B" : "R"}`;
    const top = topByCharWeight.get(key);
    if (top && top.code !== code && top.weight >= 8) collisions.add(code);
  }

  // Pass 2 (fast, ~30 ms): checks codes that are missing, weak or in collision (e.g. "*", "@")
  // using short probes in context ("5<glyph>5" and "a<glyph>b").
  const owned = new Set<string>();
  for (const [key, top] of topByCharWeight) if (top.weight >= 8) owned.add(key);
  const needProbe = [...seenCodes].filter((c) => !codeToChar.has(c) || !strongCodes.has(c) || collisions.has(c));
  if (needProbe.length > 0 && needProbe.length <= 40) {
    await probeWeakCodes(info, needProbe, recognize, codeToChar, votes, strongCodes, collisions, boldCodes, owned);
  }

  return { fingerprint: info.fingerprint, codeToChar, boldCodes, emptyCodes };
}

/** Measures the median width of the dark stems per line/code to tell bold from regular. */
function detectBoldCodes(
  layout: SyntheticLine[],
  pixBytes: Uint8Array,
  pixW: number,
  pixH: number,
  fontSize: number,
  dpiScale: number,
  boldCodes: Set<number>,
): void {
  const codeSamples = new Map<number, number[]>();
  const pxFont = fontSize * dpiScale;
  for (const ll of layout) {
    const y0 = Math.max(0, Math.floor((ll.yBaseline - fontSize * 0.85) * dpiScale));
    const y1 = Math.min(pixH - 1, Math.ceil((ll.yBaseline + fontSize * 0.1) * dpiScale));
    const x0 = Math.max(0, Math.floor((ll.chars[0].visX0 - 2) * dpiScale));
    const x1 = Math.min(pixW - 1, Math.ceil((ll.chars[ll.chars.length - 1].visX1 + 2) * dpiScale));
    const runs: number[] = [];
    for (let y = y0; y <= y1; y++) {
      let run = 0;
      for (let x = x0; x <= x1; x++) {
        const dark = pixBytes[(y * pixW + x) * 3] < 160;
        if (dark) run++;
        else if (run > 0) {
          runs.push(run);
          run = 0;
        }
      }
      if (run > 0) runs.push(run);
    }
    if (runs.length < 8) continue;
    runs.sort((a, b) => a - b);
    const ratio = runs[Math.floor(runs.length * 0.4)] / pxFont;
    for (const ch of ll.chars) {
      let arr = codeSamples.get(ch.code);
      if (!arr) {
        arr = [];
        codeSamples.set(ch.code, arr);
      }
      arr.push(ratio);
    }
  }
  for (const [code, arr] of codeSamples) {
    arr.sort((a, b) => a - b);
    const med = arr[Math.floor(arr.length / 2)];
    if (med >= 0.125) boldCodes.add(code);
  }
}

/** Quick probe for isolated glyphs or rare symbols ("*", "@") that the sentence OCR missed or mistook. */
async function probeWeakCodes(
  info: Type3FontInfo,
  codes: number[],
  recognize: Recognizer,
  codeToChar: Map<number, string>,
  votes: Map<number, Map<string, number>>,
  strongCodes: Set<number>,
  collisions: Set<number>,
  boldCodes: Set<number>,
  owned: Set<string>,
): Promise<void> {
  const fsz = 24;
  const rowH = 42;
  const dpi = 200;
  const dpiScale = dpi / 72;
  const h = 36 + codes.length * rowH;
  const w = 320;

  const s = new mupdf.PDFDocument();
  let png: Uint8Array;
  const probes: { code: number; yBase: number; left: string; right: string; x0: number; x1: number }[] = [];
  try {
    const gf = s.graftObject(info.ref);
    const hDict = s.newDictionary();
    hDict.put("Type", s.newName("Font"));
    hDict.put("Subtype", s.newName("Type1"));
    hDict.put("BaseFont", s.newName("Helvetica"));
    hDict.put("Encoding", s.newName("WinAnsiEncoding"));
    const hRef = s.addObject(hDict);

    let ops = "0 0 0 rg\nBT\n";
    codes.forEach((code, idx) => {
      const yBase = 34 + idx * rowH;
      const pdfY = h - yBase;
      const gname = info.codeToGlyphName.get(code);
      const gb = gname ? info.glyphBoxes.get(gname) : undefined;
      const gw = gb && !gb.empty ? Math.max(0.25, gb.maxX - Math.min(0, gb.minX)) * fsz : fsz * 0.55;
      const hex = code.toString(16).padStart(2, "0");

      // Probe 1: 5<glyph>5 (good for symbols and digits)
      const ax1 = 24,
        agx = ax1 + fsz * 0.65,
        ax2 = agx + gw + 2;
      ops += `/FH ${fsz} Tf 1 0 0 1 ${ax1.toFixed(1)} ${pdfY.toFixed(1)} Tm (5) Tj\n`;
      ops += `/F0 ${fsz} Tf 1 0 0 1 ${agx.toFixed(1)} ${pdfY.toFixed(1)} Tm <${hex}> Tj\n`;
      ops += `/FH ${fsz} Tf 1 0 0 1 ${ax2.toFixed(1)} ${pdfY.toFixed(1)} Tm (5) Tj\n`;
      probes.push({ code, yBase, left: "5", right: "5", x0: ax1 - 6, x1: ax2 + fsz });

      // Probe 2: a<glyph>b (good for "@", letters and punctuation)
      const bx1 = 170,
        bgx = bx1 + fsz * 0.65,
        bx2 = bgx + gw + 2;
      ops += `/FH ${fsz} Tf 1 0 0 1 ${bx1.toFixed(1)} ${pdfY.toFixed(1)} Tm (a) Tj\n`;
      ops += `/F0 ${fsz} Tf 1 0 0 1 ${bgx.toFixed(1)} ${pdfY.toFixed(1)} Tm <${hex}> Tj\n`;
      ops += `/FH ${fsz} Tf 1 0 0 1 ${bx2.toFixed(1)} ${pdfY.toFixed(1)} Tm (b) Tj\n`;
      probes.push({ code, yBase, left: "a", right: "b", x0: bx1 - 6, x1: bx2 + fsz });
    });
    ops += "ET\n";

    const res = s.newDictionary();
    const fdict = s.newDictionary();
    fdict.put("F0", gf);
    fdict.put("FH", hRef);
    res.put("Font", fdict);
    s.insertPage(-1, s.addPage([0, 0, w, h], 0, res, ops));
    const p = s.loadPage(0);
    const pix = p.toPixmap(mupdf.Matrix.scale(dpiScale, dpiScale), mupdf.ColorSpace.DeviceRGB, false, true);
    png = new Uint8Array(pix.asPNG());
    pix.destroy();
    p.destroy();
  } finally {
    s.destroy();
  }

  const words: OcrWord[] = await recognize(png);
  const probeHits = new Map<number, { ch: string; conf: number }[]>();
  for (const word of words) {
    const t = word.text.trim();
    const chars = [...t];
    if (chars.length !== 3) continue;
    const wxMid = (word.bbox[0] + word.bbox[2]) / 2 / dpiScale;
    const wyMid = (word.bbox[1] + word.bbox[3]) / 2 / dpiScale;
    const match = probes.find(
      (pr) =>
        chars[0] === pr.left &&
        chars[2] === pr.right &&
        wxMid >= pr.x0 &&
        wxMid <= pr.x1 &&
        Math.abs(wyMid - (pr.yBase - fsz * 0.35)) < rowH * 0.45,
    );
    if (!match) continue;
    const midConf = word.symbols?.[1]?.confidence ?? word.confidence ?? 50;
    let list = probeHits.get(match.code);
    if (!list) {
      list = [];
      probeHits.set(match.code, list);
    }
    list.push({ ch: chars[1], conf: midConf });
  }

  for (const [code, hits] of probeHits) {
    if (!hits.length) continue;
    const wt = boldCodes.has(code) ? "B" : "R";
    // Prefers candidates that do not yet belong with high confidence to another glyph of the same weight
    hits.sort((a, b) => {
      const aOwned = owned.has(`${a.ch}|${wt}`) ? 1 : 0;
      const bOwned = owned.has(`${b.ch}|${wt}`) ? 1 : 0;
      if (aOwned !== bOwned) return aOwned - bOwned;
      return b.conf - a.conf;
    });
    const best = hits[0];
    const bestOwned = owned.has(`${best.ch}|${wt}`);
    // If it had no mapping yet, there was a suspicious collision, or the probes agree against a weak vote
    const bothAgree = hits.length >= 2 && hits[0].ch === hits[1].ch;
    const prevVotes = votes.get(code);
    const prevTopWeight = prevVotes ? Math.max(...prevVotes.values()) : 0;
    const isCollision =
      collisions.has(code) && !bestOwned && best.ch !== codeToChar.get(code) && (bothAgree || best.conf >= 55);
    if (
      !codeToChar.has(code) ||
      isCollision ||
      (!strongCodes.has(code) && (bothAgree || (best.conf >= 75 && prevTopWeight <= 2)))
    ) {
      codeToChar.set(code, best.ch);
    }
  }
}
