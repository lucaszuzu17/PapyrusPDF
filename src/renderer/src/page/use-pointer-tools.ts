import { type PointerEvent as RPE, useRef, useState } from "react";
import { fontStyle } from "../../../engine/fontname.ts";
import { engine, type Point } from "../api.ts";
import { blockStyle, blockText } from "./edit-text.ts";
import { area, inside, norm } from "./page-geometry.ts";
import { type PointerTargets, TEXT_TOOLS } from "./page-types.ts";

/** What each tool does with the pointer on the page. */
export function usePointerTools({
  app,
  index,
  info,
  toPt,
  overlay,
  blocks,
  annots,
  sel,
  setSel,
  nearest,
  charsIn,
  markSelection,
  editing,
  setEditing,
  freeText,
  setFreeText,
  setSelAnnot,
  setMeasured,
  placing,
}: PointerTargets) {
  const { zoom, tool } = app;
  const { createFieldAt, createLinkAt, placeOverlayImage, placeSignature, placeStamp } = placing;
  const [drag, setDrag] = useState<{ a: Point; b: Point } | null>(null);
  const [ink, setInk] = useState<Point[] | null>(null);
  const moved = useRef(false);
  // The pencil stroke being drawn; `ink` only shows it. When the window is busy, the pointer events arrive
  // together, before React renders again, so the handlers would read an `ink` that is out of date.
  const stroke = useRef<Point[] | null>(null);

  // ---------- pointer ----------
  const onDown = (e: RPE) => {
    if (e.button !== 0 || tool === "hand" || editing || freeText) return;
    const p = toPt(e);
    moved.current = false;
    overlay.current?.setPointerCapture(e.pointerId);
    if (tool === "ink") {
      stroke.current = [p];
      setInk([p]);
      return;
    }
    if (TEXT_TOOLS.includes(tool) && tool !== "edittext") {
      const i = nearest(p);
      setSel(i >= 0 ? [i, i] : null);
    }
    setDrag({ a: p, b: p });
  };
  const onMove = (e: RPE) => {
    if (!drag && !stroke.current) return;
    const p = toPt(e);
    if (stroke.current) {
      // Chromium merges the moves it could not deliver in time; the merged positions are the stroke's shape.
      const merged = e.nativeEvent.getCoalescedEvents();
      const pts = [...stroke.current];
      for (const q of merged.length ? merged.map(toPt) : [p]) {
        const last = pts[pts.length - 1];
        if (Math.hypot(q[0] - last[0], q[1] - last[1]) * zoom > 0.5) pts.push(q);
      }
      stroke.current = pts;
      setInk(pts);
      return;
    }
    if (drag) {
      if (Math.hypot(p[0] - drag.a[0], p[1] - drag.a[1]) * zoom > 3) moved.current = true;
      setDrag({ a: drag.a, b: p });
      if (sel && moved.current) {
        const i = nearest(p);
        if (i >= 0) setSel([sel[0], i]);
      }
    }
  };
  const onUp = async (e: RPE) => {
    const p = toPt(e);
    const pts = stroke.current;
    if (pts) {
      stroke.current = null;
      setInk(null);
      if (pts.length > 1)
        await app.mutate(app.t("common.drawing"), () =>
          engine.addAnnotation(index, { kind: "Ink", strokes: [pts], color: app.color }),
        );
      return;
    }
    const d = drag;
    setDrag(null);
    if (!d) return;
    const r = norm(d.a, p);
    const big = (r[2] - r[0]) * zoom > 6 && (r[3] - r[1]) * zoom > 6;
    switch (tool) {
      case "select":
        if (!moved.current) {
          setSel(null);
          const hit = annots.filter((a) => inside(p, a.rect)).sort((x, y) => area(x.rect) - area(y.rect))[0];
          setSelAnnot(hit ? hit.id : null);
        }
        break;
      case "highlight":
      case "underline":
      case "strikeout":
        if (sel && moved.current) {
          // The end comes from this event: `sel` may be behind it (see `stroke`).
          const end = nearest(p);
          await markSelection(
            tool === "highlight" ? "Highlight" : tool === "underline" ? "Underline" : "StrikeOut",
            app.color,
            charsIn([sel[0], end >= 0 ? end : sel[1]]),
          );
        } else setSel(null);
        break;
      case "note": {
        const text = await app.ask({
          kind: "prompt",
          title: app.t("pv.newNoteTitle"),
          message: app.t("pv.newNoteMsg"),
          multiline: true,
          value: "",
        });
        if (text)
          await app.mutate(app.t("common.annotating"), () =>
            engine.addAnnotation(index, { kind: "Text", at: [p[0] - 10, p[1] - 10], contents: text, color: app.color }),
          );
        break;
      }
      case "freetext":
        setFreeText({ rect: big ? r : [p[0], p[1], p[0] + 200, p[1] + 28], text: "" });
        break;
      case "rect":
      case "ellipse":
        if (big)
          await app.mutate(app.t("common.drawing"), () =>
            engine.addAnnotation(index, { kind: tool === "rect" ? "Square" : "Circle", rect: r, color: app.color }),
          );
        break;
      case "line":
      case "arrow":
        if (moved.current)
          await app.mutate(app.t("common.drawing"), () =>
            engine.addAnnotation(index, { kind: "Line", from: d.a, to: p, arrow: tool === "arrow", color: app.color }),
          );
        break;
      case "redact":
        if (big)
          await app.mutate(app.t("common.marking"), () => engine.addAnnotation(index, { kind: "Redact", rect: r }));
        break;
      case "signature":
        await placeSignature(p);
        break;
      case "stamp":
        await placeStamp(p);
        break;
      case "overlayimg":
        await placeOverlayImage(r, big, p);
        break;
      case "measure":
        if (moved.current) setMeasured({ a: d.a, b: p });
        else setMeasured(null);
        break;
      case "link":
        if (big) await createLinkAt(r);
        break;
      case "addfield":
        if (big) await createFieldAt(r);
        break;
      case "addtext": {
        const w = Math.max(180, info.x + info.width - p[0] - 24);
        const pageMaxW = Math.max(80, info.x + info.width - p[0] - 8);
        const sz = 12;
        setEditing({
          block: null,
          origin: [p[0], p[1] + sz * 0.85],
          area: [p[0], p[1], p[0] + w, p[1] + sz * 1.6],
          text: "",
          initialText: "",
          font: "Helvetica",
          origBold: false,
          origItalic: false,
          size: sz,
          bold: false,
          italic: false,
          color: [0, 0, 0],
          align: "left",
          erase: false,
          lineHeight: sz * 1.25,
          maxWidth: w,
          origMaxWidth: w,
          freeWidth: pageMaxW,
          manualWidth: false,
        });
        break;
      }
      case "edittext": {
        const b = (blocks ?? []).filter((bl) => inside(p, bl.bbox)).sort((a, b) => area(a.bbox) - area(b.bbox))[0];
        if (b) {
          const l0 = b.lines[0];
          const st = blockStyle(b);
          const fs = fontStyle(st.font);
          const lh = b.lines.length > 1 ? b.lines[1].origin[1] - l0.origin[1] : st.size * 1.2;
          const txt = blockText(b);
          const origW = Math.max(24, b.bbox[2] - b.bbox[0] + 4);
          const pageMaxW = Math.max(origW, info.x + info.width - b.bbox[0] - 8);
          const rightLimit = (blocks ?? [])
            .filter(
              (o) => o !== b && o.bbox[1] < b.bbox[3] - 1 && o.bbox[3] > b.bbox[1] + 1 && o.bbox[0] >= b.bbox[2] - 2,
            )
            .reduce((lim, o) => Math.min(lim, o.bbox[0] - b.bbox[0] - 6), pageMaxW);
          const freeWidth = Math.max(origW, rightLimit);
          setEditing({
            block: b,
            origin: l0.origin,
            area: b.bbox,
            areas: b.lines.map((l) => l.bbox),
            text: txt,
            initialText: txt,
            font: st.font,
            origBold: fs.bold,
            origItalic: fs.italic,
            size: Math.round(st.size * 10) / 10,
            bold: fs.bold,
            italic: fs.italic,
            color: st.color,
            align: "left",
            erase: true,
            lineHeight: lh > 0 ? lh : st.size * 1.2,
            maxWidth: origW,
            origMaxWidth: origW,
            freeWidth,
            manualWidth: false,
          });
        }
        break;
      }
    }
  };

  return { drag, ink, onDown, onMove, onUp };
}
