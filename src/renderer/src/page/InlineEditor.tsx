import type { Dispatch, PointerEvent as RPE, SetStateAction } from "react";
import { cssFontFamily, fontStyle } from "../../../engine/fontname.ts";
import { type EditTextResult, engine, type PageInfo, type Rect } from "../api.ts";
import { type RGB, useApp } from "../state.tsx";
import { blockStyle, countWrappedLines, measureCssText, styledFontName } from "./edit-text.ts";
import { rgbCss } from "./page-geometry.ts";
import type { EditingState } from "./page-types.ts";

const EDIT_COLORS: RGB[] = [
  [0, 0, 0],
  [0.1, 0.25, 0.7],
  [0.8, 0.1, 0.1],
  [0.1, 0.5, 0.2],
  [0.4, 0.4, 0.4],
];

interface Props {
  editing: EditingState;
  setEditing: Dispatch<SetStateAction<EditingState | null>>;
  index: number;
  info: PageInfo;
  W: number;
  toPx: (x: number, y: number) => readonly [number, number];
  box: (r: Rect) => { left: number; top: number; width: number; height: number };
}

/** The editor over a block of text of the page, with its small toolbar. */
export function InlineEditor({ editing, setEditing, index, info, W, toPx, box }: Props) {
  const app = useApp();
  const { zoom } = app;

  const commitEdit = async () => {
    if (!editing) return;
    const ed = editing;
    setEditing(null);
    if (ed.erase) {
      const styleChanged =
        ed.bold !== ed.origBold ||
        ed.italic !== ed.origItalic ||
        ed.align !== "left" ||
        Math.abs(ed.maxWidth - ed.origMaxWidth) > 2 ||
        (ed.block &&
          (Math.abs(ed.size - blockStyle(ed.block).size) > 0.2 ||
            ed.color.join() !== blockStyle(ed.block).color.join()));
      if (ed.text === ed.initialText && !styleChanged) return;
    } else if (!ed.text.trim()) {
      return;
    }
    const effFont = styledFontName(ed.font, ed.bold, ed.italic, ed.origBold, ed.origItalic);
    const lh = ed.block && Math.abs(ed.size - blockStyle(ed.block).size) <= 0.2 ? ed.lineHeight : ed.size * 1.22;
    const out: { fonts: EditTextResult["fonts"] | null } = { fonts: null };
    const ok = await app.mutate(ed.erase ? app.t("pv.editingText") : app.t("pv.insertingText"), async () => {
      const r = await engine.editText({
        page: index,
        area: ed.area,
        areas: ed.areas,
        text: ed.text,
        origin: ed.origin,
        size: ed.size,
        color: ed.color,
        font: effFont,
        maxWidth: ed.maxWidth,
        lineHeight: lh,
        align: ed.align,
        erase: ed.erase,
      });
      out.fonts = r.fonts;
      return r;
    });
    // tells when something was replaced with "?" or when the text did not all come out in the document's own font
    const f = out.fonts;
    if (ok && f) {
      const name = fontStyle(effFont).family;
      if ((f.substituted ?? 0) > 0) {
        app.notify(app.t("pv.fontSubst", { n: f.substituted ?? 0 }));
      } else if (ed.erase && f.system && !f.fallback) {
        app.notify(app.t("pv.fontSystem", { font: f.system }));
      } else if (ed.erase && f.fallback && (f.original || f.system)) {
        app.notify(app.t("pv.fontFallbackPartial", { name }));
      } else if (ed.erase && f.fallback) {
        app.notify(app.t("pv.fontFallbackAll", { name }));
      }
    }
  };

  const r = editing.area;
  const lh =
    editing.block && Math.abs(editing.size - blockStyle(editing.block).size) <= 0.2
      ? editing.lineHeight
      : editing.size * 1.22;
  const pageMaxW = Math.max(40, info.x + info.width - r[0] - 6);
  const boxW = Math.min(pageMaxW, Math.max(editing.maxWidth, 40));
  const fontFam = cssFontFamily(editing.font);
  const estLines = countWrappedLines(editing.text, boxW - 2, fontFam, editing.size, editing.bold, editing.italic);
  const overflows = editing.erase && estLines * lh > r[3] - r[1] + lh * 0.6;
  const minH = Math.max(r[3] - r[1] + 4, estLines * lh + 6);
  const boxH = Math.max(minH, editing.boxHeight ?? 0);
  const edRect: Rect = [r[0] - 2, r[1] - 2, r[0] + boxW + 6, r[1] + boxH];
  const [tx, ty] = toPx(edRect[0], edRect[1]);
  const [wx, wy] = toPx(edRect[0], edRect[3] + 2);
  const keepFocus = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const updateWithAutoWidth = (next: EditingState): EditingState => {
    if (next.manualWidth || !next.block || next.block.lines.length !== 1 || next.text.includes("\n")) return next;
    const need = measureCssText(next.text, cssFontFamily(next.font), next.size, next.bold, next.italic) * 1.06 + 10;
    const maxWidth = Math.min(next.freeWidth, Math.max(next.origMaxWidth, need));
    return { ...next, maxWidth };
  };
  const startResize = (mode: "e" | "se") => (e: RPE<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX,
      sy = e.clientY;
    const sw = boxW,
      sh = boxH;
    const onMove = (ev: globalThis.PointerEvent) => {
      const nw = Math.min(pageMaxW, Math.max(40, sw + (ev.clientX - sx) / zoom));
      const nh = mode === "se" ? Math.max(editing.size * 1.4, sh + (ev.clientY - sy) / zoom) : undefined;
      setEditing((cur) =>
        cur ? { ...cur, maxWidth: nw, manualWidth: true, ...(nh !== undefined ? { boxHeight: nh } : {}) } : cur,
      );
    };
    const onEnd = () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onEnd);
      el.removeEventListener("pointercancel", onEnd);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onEnd);
    el.addEventListener("pointercancel", onEnd);
  };
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the toolbar only stops the mouse from stealing focus from the text being edited; its buttons do the work. */}
      <div
        className="etbar"
        style={{ left: Math.max(4, Math.min(tx, W - 320)), top: Math.max(4, ty - 36) }}
        onMouseDown={keepFocus}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          title={app.t("pv.fontDec")}
          onClick={() =>
            setEditing(
              updateWithAutoWidth({
                ...editing,
                size: Math.max(6, Math.round((editing.size - 1) * 10) / 10),
              }),
            )
          }
        >
          A−
        </button>
        <span className="et-sz">{Math.round(editing.size)}pt</span>
        <button
          type="button"
          title={app.t("pv.fontInc")}
          onClick={() =>
            setEditing(
              updateWithAutoWidth({
                ...editing,
                size: Math.min(96, Math.round((editing.size + 1) * 10) / 10),
              }),
            )
          }
        >
          A+
        </button>
        <span className="et-sep" />
        <button
          type="button"
          title={app.t("pv.bold")}
          className={editing.bold ? "on" : ""}
          onClick={() => setEditing(updateWithAutoWidth({ ...editing, bold: !editing.bold }))}
        >
          <b>{app.t("pv.boldSym")}</b>
        </button>
        <button
          type="button"
          title={app.t("pv.italic")}
          className={editing.italic ? "on" : ""}
          onClick={() => setEditing(updateWithAutoWidth({ ...editing, italic: !editing.italic }))}
        >
          <i>{app.t("pv.italicSym")}</i>
        </button>
        <span className="et-sep" />
        <button
          type="button"
          title={app.t("pv.alignLeft")}
          className={editing.align === "left" ? "on" : ""}
          onClick={() => setEditing({ ...editing, align: "left" })}
        >
          ⯇
        </button>
        <button
          type="button"
          title={app.t("pv.alignCenter")}
          className={editing.align === "center" ? "on" : ""}
          onClick={() => setEditing({ ...editing, align: "center" })}
        >
          ≡
        </button>
        <button
          type="button"
          title={app.t("pv.alignRight")}
          className={editing.align === "right" ? "on" : ""}
          onClick={() => setEditing({ ...editing, align: "right" })}
        >
          ⯈
        </button>
        <span className="et-sep" />
        {EDIT_COLORS.map((c) => (
          <button
            key={c.join()}
            type="button"
            title={app.t("pv.textColor")}
            className={c.join() === editing.color.join() ? "et-sw on" : "et-sw"}
            style={{ background: rgbCss(c) }}
            onClick={() => setEditing({ ...editing, color: c })}
          />
        ))}
        <span className="et-sep" />
        <button type="button" className="et-ok" title={app.t("pv.confirmTip")} onClick={commitEdit}>
          ✓
        </button>
        <button type="button" title={app.t("pv.cancelTip")} onClick={() => setEditing(null)}>
          ✕
        </button>
      </div>
      <div className="editor-wrap" style={box(edRect)} onPointerDown={(e) => e.stopPropagation()}>
        <textarea
          className={overflows ? "editor overflow" : "editor"}
          // biome-ignore lint/a11y/noAutofocus: the text editor opens where the user clicked to edit, ready to type.
          autoFocus
          value={editing.text}
          placeholder={editing.erase ? undefined : app.t("pv.addTextPh")}
          style={{
            width: "100%",
            height: "100%",
            fontSize: editing.size * zoom,
            lineHeight: `${lh * zoom}px`,
            textAlign: editing.align,
            fontFamily: fontFam,
            fontWeight: editing.bold ? 700 : 400,
            fontStyle: editing.italic ? "italic" : "normal",
            color: rgbCss(editing.color),
          }}
          onChange={(e) => setEditing(updateWithAutoWidth({ ...editing, text: e.target.value }))}
          onKeyDown={(e) => {
            if (e.key === "Escape") setEditing(null);
            if (e.key === "Enter" && e.ctrlKey) commitEdit();
          }}
          onBlur={commitEdit}
        />
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a mouse-only resize handle; the box width can also be set without it. */}
        <div
          className="editor-grip-e"
          title={app.t("pv.gripEastTip")}
          onMouseDown={keepFocus}
          onPointerDown={startResize("e")}
          onDoubleClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const nextW = boxW < editing.freeWidth - 4 ? editing.freeWidth : pageMaxW;
            setEditing({ ...editing, maxWidth: nextW, manualWidth: true });
          }}
        />
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a mouse-only resize handle; the box size can also be set without it. */}
        <div
          className="editor-grip-se"
          title={app.t("pv.gripSeTip")}
          onMouseDown={keepFocus}
          onPointerDown={startResize("se")}
        />
      </div>
      {overflows && (
        <div className="editor-warn" style={{ left: wx, top: wy }}>
          {app.t("pv.overflowWarn")}
        </div>
      )}
    </>
  );
}
