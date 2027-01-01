import { useEffect, useMemo, useRef, useState } from "react";
import { engine, engineAt, type Point, type Quad, type TextBlock, type TextLine } from "../api.ts";
import type { RGB } from "../state.tsx";
import { qbox } from "./page-geometry.ts";
import { type App, type FlatChar, TEXT_TOOLS } from "./page-types.ts";

/** The page's text, and the part of it that is selected. */
export function useTextSelection(app: App, index: number, visible: boolean) {
  const { tool, doc } = app;
  const docId = doc?.id ?? 0;
  const rev = doc?.rev ?? 0;
  const gen = doc?.gen ?? 0;
  const [blocks, setBlocks] = useState<TextBlock[] | null>(null);
  const [sel, setSel] = useState<[number, number] | null>(null);
  const tokenRef = useRef({ docId, rev, gen, index });
  tokenRef.current = { docId, rev, gen, index };

  const needsText = TEXT_TOOLS.includes(tool);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `docId`, `rev` and `gen` are deliberate triggers: text and selection reset whenever the document or its revision changes.
  useEffect(() => {
    setBlocks(null);
    setSel(null);
  }, [docId, rev, gen]);

  // Drop cached text blocks when scrolled offscreen with no active selection to bound memory.
  useEffect(() => {
    if (!visible && !sel && blocks !== null) setBlocks(null);
  }, [visible, sel, blocks]);

  useEffect(() => {
    if (!visible || !needsText || !doc || blocks) return;
    let dead = false;
    engineAt(docId)
      .pageText(index)
      .then((b) => {
        if (dead) return;
        const cur = tokenRef.current;
        if (cur.docId !== docId || cur.rev !== rev || cur.gen !== gen || cur.index !== index) return;
        setBlocks(b);
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [visible, needsText, blocks, index, docId, rev, gen, doc]);

  const flat = useMemo<FlatChar[]>(
    () =>
      (blocks ?? []).flatMap((b) => b.lines.flatMap((l) => l.chars.map((ch) => ({ c: ch.c, quad: ch.quad, line: l })))),
    [blocks],
  );

  // ---------- text selection ----------
  const nearest = (p: Point) => {
    let best = -1,
      bd = Infinity;
    flat.forEach((f, i) => {
      const [x0, y0, x1, y1] = qbox(f.quad);
      const dx = p[0] < x0 ? x0 - p[0] : p[0] > x1 ? p[0] - x1 : 0;
      const dy = p[1] < y0 ? y0 - p[1] : p[1] > y1 ? p[1] - y1 : 0;
      const d = dx + dy * 4;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return bd < 40 ? best : -1;
  };
  const charsIn = (s: [number, number]) => flat.slice(Math.min(...s), Math.max(...s) + 1);
  const range = sel ? charsIn(sel) : [];
  const lineQuads = (chars: FlatChar[]): Quad[] => {
    const out: Quad[] = [];
    let cur: FlatChar[] = [];
    const flush = () => {
      if (!cur.length) return;
      const a = cur[0].quad,
        b = cur[cur.length - 1].quad;
      out.push([a[0], a[1], b[2], b[3], a[4], a[5], b[6], b[7]]);
      cur = [];
    };
    for (const ch of chars) {
      if (cur.length && cur[0].line !== ch.line) flush();
      cur.push(ch);
    }
    flush();
    return out;
  };
  const selectedText = () => {
    let s = "",
      prev: TextLine | null = null;
    for (const ch of range) {
      if (prev && prev !== ch.line) s += "\n";
      s += ch.c;
      prev = ch.line;
    }
    return s.replace(/[ \t]+\n/g, "\n").trim();
  };
  const markSelection = async (kind: "Highlight" | "Underline" | "StrikeOut", color: RGB, chars = range) => {
    const quads = lineQuads(chars.filter((c) => c.c.trim()));
    setSel(null);
    if (quads.length)
      await app.mutate(app.t("common.annotating"), () => engine.addAnnotation(index, { kind, quads, color }));
  };

  return { blocks, sel, setSel, nearest, charsIn, range, lineQuads, selectedText, markSelection };
}
