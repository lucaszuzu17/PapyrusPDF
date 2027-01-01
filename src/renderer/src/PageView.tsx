// One page: image rendered by the engine + interaction layer on top.
import { useEffect, useMemo, useRef, useState } from "react";
import { engine, type PageInfo, type Point, type Quad, type Rect } from "./api.ts";
import { Icon } from "./icons.tsx";
import { formatMeasure } from "./page/edit-text.ts";
import { Field } from "./page/Field.tsx";
import { InlineEditor } from "./page/InlineEditor.tsx";
import { norm, qbox, rgbCss } from "./page/page-geometry.ts";
import { DRAG_TOOLS, type EditingState } from "./page/page-types.ts";
import { placingTools } from "./page/placing-tools.ts";
import { usePageKeys } from "./page/use-page-keys.ts";
import { usePageRendering } from "./page/use-page-rendering.ts";
import { usePointerTools } from "./page/use-pointer-tools.ts";
import { useTextSelection } from "./page/use-text-selection.ts";
import { useApp } from "./state.tsx";

export interface IndexedSearchHit {
  readonly i: number;
  readonly page: number;
  readonly quads: Quad[];
}

export function PageView({
  index,
  info,
  visible,
  hits: providedHits,
  onPinChange,
}: {
  index: number;
  info: PageInfo;
  visible: boolean;
  hits?: readonly IndexedSearchHit[];
  onPinChange?: (page: number, pinned: boolean) => void;
}) {
  const app = useApp();
  const { zoom, tool } = app;
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const [selAnnot, setSelAnnot] = useState<number | null>(null);
  const [editing, setEditing] = useState<EditingState | null>(null);
  const [freeText, setFreeText] = useState<{ rect: Rect; text: string } | null>(null);
  const [measured, setMeasured] = useState<{ a: Point; b: Point } | null>(null);
  const [hasFocus, setHasFocus] = useState(false);

  const W = info.width * zoom,
    H = info.height * zoom;
  const toPx = (x: number, y: number) => [(x - info.x) * zoom, (y - info.y) * zoom] as const;
  const toPt = (e: { clientX: number; clientY: number }): Point => {
    const r = overlay.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / zoom + info.x, (e.clientY - r.top) / zoom + info.y];
  };

  const { rendered, annots, fields, links } = usePageRendering(canvas, index, visible);
  const selection = useTextSelection(app, index, visible);
  const { blocks, sel, setSel, range, lineQuads, selectedText, markSelection } = selection;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tool` is a deliberate trigger: switching tools clears the selection and any edit in progress.
  useEffect(() => {
    setSel(null);
    setSelAnnot(null);
    setEditing(null);
    setFreeText(null);
    setMeasured(null);
  }, [tool]);

  const placing = placingTools(app, index, info, fields);
  const { openLink } = placing;
  const { drag, ink, onDown, onMove, onUp } = usePointerTools({
    ...selection,
    app,
    index,
    info,
    toPt,
    overlay,
    annots,
    editing,
    setEditing,
    freeText,
    setFreeText,
    setSelAnnot,
    setMeasured,
    placing,
  });

  const commitFreeText = async () => {
    if (!freeText) return;
    const ft = freeText;
    setFreeText(null);
    if (ft.text.trim())
      await app.mutate(app.t("common.annotating"), () =>
        engine.addAnnotation(index, { kind: "FreeText", rect: ft.rect, contents: ft.text, size: 12, color: app.color }),
      );
  };

  usePageKeys(app, index, selAnnot, setSelAnnot, range, selectedText);

  const isPinned = Boolean(editing || freeText || sel || selAnnot !== null || drag || ink || measured || hasFocus);
  useEffect(() => {
    onPinChange?.(index, isPinned);
  }, [onPinChange, index, isPinned]);
  useEffect(() => () => onPinChange?.(index, false), [onPinChange, index]);

  const fallbackHits = useMemo(() => {
    if (providedHits !== undefined) return providedHits;
    const out: IndexedSearchHit[] = [];
    for (let i = 0; i < app.search.hits.length; i++) {
      const h = app.search.hits[i];
      if (h.page === index) out.push({ i, page: h.page, quads: h.quads });
    }
    return out;
  }, [providedHits, app.search.hits, index]);
  const hits = providedHits ?? fallbackHits;
  const box = (r: Rect, extra: Record<string, string | number> = {}) => {
    const [x, y] = toPx(r[0], r[1]);
    return { left: x, top: y, width: (r[2] - r[0]) * zoom, height: (r[3] - r[1]) * zoom, ...extra };
  };
  const selAnn = annots.find((a) => a.id === selAnnot);
  const cursor =
    {
      select: "text",
      hand: "grab",
      edittext: "default",
      addtext: "text",
      signature: "copy",
      stamp: "copy",
      overlayimg: "copy",
      measure: "crosshair",
    }[tool as string] ?? "crosshair";
  const activeMeasure = drag && tool === "measure" ? drag : measured;
  const pageClass = app.readMode === "normal" ? "page" : `page rm-${app.readMode}`;

  return (
    <div
      className={pageClass}
      style={{ width: W, height: H }}
      data-page={index}
      onFocusCapture={() => setHasFocus(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHasFocus(false);
      }}
    >
      <canvas ref={canvas} style={{ width: W, height: H }} />
      {!rendered && <div className="page-loading">{app.t("pv.loadingPage", { n: index + 1 })}</div>}
      <div
        ref={overlay}
        className="overlay"
        style={{ cursor }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
      >
        {hits.flatMap((h) =>
          h.quads.map((q, k) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: these highlight boxes hold no state; a hit's quads have no identity beyond their position.
              key={`${h.i}-${k}`}
              className={h.i === app.search.active ? "hit active" : "hit"}
              style={box(qbox(q))}
            />
          )),
        )}
        {lineQuads(range).map((q, k) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: these selection boxes hold no state and are rebuilt whole on every selection change.
          <div key={k} className="tsel" style={box(qbox(q))} />
        ))}
        {tool === "edittext" &&
          !editing &&
          (blocks ?? []).map((b, k) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: these outline boxes hold no state; text blocks have no id and the list is rebuilt when the page text reloads.
            <div key={k} className="eblock" style={box(b.bbox)} />
          ))}
        {tool === "redact" &&
          annots
            .filter((a) => a.kind === "Redact")
            .map((a) => (
              <div key={a.id} className="redmark" style={box(a.rect)}>
                {a.contents && <span className="redmark-lbl">{a.contents}</span>}
              </div>
            ))}
        {tool === "select" &&
          !sel &&
          links.map((l) => (
            // biome-ignore lint/a11y/useAnchorContent lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a transparent click area over a link drawn in the PDF page; turning it into a button or adding key handling would change the DOM, the styles and the keyboard flow.
            <a
              key={l.index}
              className="link-box"
              style={box(l.rect)}
              title={
                l.isExternal
                  ? app.t("pv.linkOpenExtTip", { uri: l.uri })
                  : l.targetPage >= 0
                    ? app.t("pv.linkGoPageTip", { n: l.targetPage + 1 })
                    : l.uri
              }
              onPointerDown={(e) => e.stopPropagation()}
              // biome-ignore lint/a11y/useValidAnchor: the click opens the PDF link inside the app (a page jump or a confirmed external URL), which an href cannot express.
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openLink(l);
              }}
            />
          ))}
        {tool === "link" &&
          links.map((l) => (
            // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a mouse target drawn over a PDF link in link-editing mode; giving it a role and key handling would change the keyboard flow.
            <div
              key={l.index}
              className="link-edit"
              style={box(l.rect)}
              title={l.isExternal ? l.uri : `${app.t("common.page")} ${l.targetPage + 1}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={async (e) => {
                e.stopPropagation();
                const target = l.isExternal ? l.uri : app.t("pv.delLinkPageTarget", { n: l.targetPage + 1 });
                const ok = await app.ask({
                  kind: "confirm",
                  title: app.t("pv.delLinkTitle"),
                  message: app.t("pv.delLinkMsg", { target }),
                });
                if (ok !== null) await app.mutate(app.t("pv.deletingLink"), () => engine.deleteLink(index, l.index));
              }}
            />
          ))}
        {selAnn && (
          <div className="asel" style={box(selAnn.rect)}>
            <div className="mini" onPointerDown={(e) => e.stopPropagation()}>
              {(selAnn.kind === "Text" || selAnn.kind === "FreeText") && (
                <button
                  type="button"
                  onClick={async () => {
                    const t = await app.ask({
                      kind: "prompt",
                      title: app.t("pv.editCommentTitle"),
                      value: selAnn.contents,
                      multiline: true,
                    });
                    if (t !== null)
                      await app.mutate(app.t("common.editing"), () =>
                        engine.setAnnotationContents(index, selAnn.id, t),
                      );
                  }}
                >
                  {app.t("common.edit")}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelAnnot(null);
                  app.mutate(app.t("common.deleting"), () => engine.deleteAnnotation(index, selAnn.id));
                }}
              >
                <Icon name="trash" size={14} /> {app.t("common.delete")}
              </button>
            </div>
          </div>
        )}
        {tool !== "addfield" &&
          fields
            .filter((f) => !f.readOnly)
            .map((f) => <Field key={f.id} f={f} index={index} style={box(f.rect)} zoom={zoom} />)}
        {tool === "addfield" &&
          fields.map((f) => (
            // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a mouse target drawn over a form field in field-editing mode; giving it a role and key handling would change the keyboard flow.
            <div
              key={f.id}
              className="field-edit"
              style={box(f.rect)}
              title={app.t("pv.fieldEditTip", { name: f.name, type: f.type })}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={async (e) => {
                e.stopPropagation();
                const ok = await app.ask({
                  kind: "confirm",
                  title: app.t("pv.removeFieldTitle"),
                  message: app.t("pv.removeFieldMsg", { name: f.name }),
                });
                if (ok !== null) await app.mutate(app.t("pv.removingField"), () => engine.deleteField(index, f.id));
              }}
            >
              <span>{f.name}</span>
            </div>
          ))}
        {range.length > 0 &&
          !drag &&
          tool === "select" &&
          (() => {
            const last = qbox(range[range.length - 1].quad);
            const [x, y] = toPx(last[2], last[3]);
            return (
              <div
                className="mini floating"
                style={{ left: Math.min(x, W - 260), top: y + 6 }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(selectedText());
                    app.notify(app.t("pv.textCopied"));
                  }}
                >
                  <Icon name="copy" size={14} /> {app.t("pv.copy")}
                </button>
                <button type="button" onClick={() => markSelection("Highlight", app.color)}>
                  {app.t("cmd.hl")}
                </button>
                <button type="button" onClick={() => markSelection("Underline", app.color)}>
                  {app.t("cmd.ul")}
                </button>
                <button type="button" onClick={() => markSelection("StrikeOut", [0.85, 0, 0])}>
                  {app.t("cmd.so")}
                </button>
              </div>
            );
          })()}
        {(drag && DRAG_TOOLS.includes(tool)) || ink ? (
          // biome-ignore lint/a11y/noSvgWithoutTitle: a live preview of the shape being drawn; a title would make screen readers announce it on every pointer move.
          <svg className="preview" width={W} height={H}>
            {drag && (tool === "line" || tool === "arrow" || tool === "measure") ? (
              <line
                x1={toPx(...drag.a)[0]}
                y1={toPx(...drag.a)[1]}
                x2={toPx(...drag.b)[0]}
                y2={toPx(...drag.b)[1]}
                className={tool === "measure" ? "meas" : ""}
              />
            ) : drag && tool === "ellipse" ? (
              (() => {
                const r = norm(drag.a, drag.b);
                const [x, y] = toPx(r[0], r[1]);
                const w = (r[2] - r[0]) * zoom,
                  h = (r[3] - r[1]) * zoom;
                return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} />;
              })()
            ) : (
              drag &&
              (() => {
                const r = norm(drag.a, drag.b);
                const [x, y] = toPx(r[0], r[1]);
                return (
                  <rect
                    x={x}
                    y={y}
                    width={(r[2] - r[0]) * zoom}
                    height={(r[3] - r[1]) * zoom}
                    className={tool === "redact" ? "red" : ""}
                  />
                );
              })()
            )}
            {ink && <polyline points={ink.map((p) => toPx(...p).join(",")).join(" ")} />}
          </svg>
        ) : null}
        {activeMeasure &&
          (() => {
            const [ax, ay] = toPx(...activeMeasure.a);
            const [bx, by] = toPx(...activeMeasure.b);
            const pt = Math.hypot(activeMeasure.b[0] - activeMeasure.a[0], activeMeasure.b[1] - activeMeasure.a[1]);
            if (pt < 1) return null;
            const mm = pt * (25.4 / 72) * app.measureScale;
            const label = formatMeasure(mm, app.measureScale, app.lang);
            return (
              <>
                {!drag && (
                  // biome-ignore lint/a11y/noSvgWithoutTitle: the measurement line is drawn for the eye; its value is in the text label next to it.
                  <svg className="preview" width={W} height={H}>
                    <line x1={ax} y1={ay} x2={bx} y2={by} className="meas" />
                    <circle cx={ax} cy={ay} r={3.5} className="meas-dot" />
                    <circle cx={bx} cy={by} r={3.5} className="meas-dot" />
                  </svg>
                )}
                <div className="meas-tag" style={{ left: (ax + bx) / 2, top: (ay + by) / 2 - 22 }}>
                  {label}
                </div>
              </>
            );
          })()}
        {editing && (
          <InlineEditor
            editing={editing}
            setEditing={setEditing}
            index={index}
            info={info}
            W={W}
            toPx={toPx}
            box={box}
          />
        )}
        {freeText && (
          <textarea
            className="editor ft"
            // biome-ignore lint/a11y/noAutofocus: the text box opens where the user clicked to add text, ready to type.
            autoFocus
            value={freeText.text}
            placeholder={app.t("pv.freeTextPh")}
            style={{ ...box(freeText.rect), fontSize: 12 * zoom, color: rgbCss(app.color) }}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => setFreeText({ ...freeText, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape") setFreeText(null);
            }}
            onBlur={commitFreeText}
          />
        )}
      </div>
    </div>
  );
}
