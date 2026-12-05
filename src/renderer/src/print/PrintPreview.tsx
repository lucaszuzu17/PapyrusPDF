import { useEffect, useRef } from "react";
import type { PrintJobOptions } from "../../../shared/print-types.ts";
import { engine } from "../api.ts";
import { Icon } from "../icons.tsx";
import { useApp } from "../state.tsx";
import type { PrintPreviewState } from "./use-print-preview.ts";

/** Right column: View (Foxit-style live preview!) */
export function PrintPreview({ opts, preview }: { opts: PrintJobOptions; preview: PrintPreviewState }) {
  const app = useApp();
  const {
    pages,
    nupLayout,
    previewCount,
    previewIdx,
    setPreviewIdx,
    curDocWmm,
    curDocHmm,
    curPaper,
    effectiveZoom,
    tileGrid,
    previewPagesNeeded,
    cm,
    pctStr,
    sheetW,
    sheetH,
    isSheetMode,
  } = preview;
  return (
    <fieldset className="pm-box pm-preview-col">
      <legend>{app.t("print.previewGroup")}</legend>
      <div className="pm-metrics">
        <div>
          <span>{app.t("print.previewZoom")}</span> <b>{pctStr}</b>
        </div>
        <div className="pm-dims">
          <span>
            {app.t("print.previewDoc")}{" "}
            <b>
              {cm(curDocWmm)} × {cm(curDocHmm)} cm
            </b>
          </span>
          <span>
            {app.t("print.previewPaper")}{" "}
            <b>
              {cm(curPaper.w)} × {cm(curPaper.h)} cm
            </b>
          </span>
        </div>
        {tileGrid && (
          <div className="pm-tile-badge">
            {app.t("print.previewTilesInfo", {
              cols: tileGrid.cols,
              rows: tileGrid.rows,
              n: tileGrid.cols * tileGrid.rows,
            })}
          </div>
        )}
      </div>

      <div className="pm-stage">
        {pages.length === 0 ? (
          <p className="empty">{app.t("print.invalidRange")}</p>
        ) : (
          <div className={opts.grayscale ? "pm-sheet gray" : "pm-sheet"} style={{ width: sheetW, height: sheetH }}>
            {opts.handling === "scale" && (
              <div
                className="pm-sheet-scale"
                style={{
                  alignItems: opts.autoCenter ? "center" : "flex-start",
                  justifyContent: opts.autoCenter ? "center" : "flex-start",
                }}
              >
                <PreviewThumb
                  page={previewPagesNeeded[0]}
                  style={{
                    width: `${((curDocWmm * effectiveZoom) / 100 / curPaper.w) * 100}%`,
                    height: `${((curDocHmm * effectiveZoom) / 100 / curPaper.h) * 100}%`,
                    outline: opts.showBorder ? "1px solid #333" : undefined,
                  }}
                />
              </div>
            )}

            {opts.handling === "poster" && tileGrid && (
              <div className="pm-sheet-poster">
                <PreviewThumb
                  page={previewPagesNeeded[0]}
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />
                <div
                  className="pm-tile-grid"
                  style={{
                    gridTemplateColumns: `repeat(${tileGrid.cols}, 1fr)`,
                    gridTemplateRows: `repeat(${tileGrid.rows}, 1fr)`,
                  }}
                >
                  {Array.from({ length: tileGrid.cols * tileGrid.rows }, (_, k) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: numbered grid cells; the position is the cell.
                    <span key={k} className="pm-tile-cell">
                      {k + 1}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {opts.handling === "multiple" && (
              <div
                className="pm-sheet-nup"
                style={{
                  gridTemplateColumns: `repeat(${nupLayout.cols}, 1fr)`,
                  gridTemplateRows: `repeat(${nupLayout.rows}, 1fr)`,
                }}
              >
                {previewPagesNeeded.map((p, idx) => (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: each cell is a slot on the sheet (it may be empty or repeat a page); the slot position is its identity.
                    key={idx}
                    className={opts.multipleBorder || opts.showBorder ? "pm-nup-cell bordered" : "pm-nup-cell"}
                  >
                    {p !== null && (
                      <PreviewThumb page={p} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                    )}
                  </div>
                ))}
              </div>
            )}

            {opts.handling === "booklet" && (
              <div className="pm-sheet-nup" style={{ gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr" }}>
                {previewPagesNeeded.map((p, idx) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: each cell is a slot on the sheet (it may be empty); the slot position is its identity.
                  <div key={idx} className={opts.showBorder ? "pm-nup-cell bordered" : "pm-nup-cell"}>
                    {p !== null && (
                      <PreviewThumb page={p} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="pm-nav">
        <button
          type="button"
          disabled={previewIdx <= 0}
          onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
          aria-label={app.t("app.prevPage")}
        >
          <Icon name="chevL" size={14} />
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, previewCount - 1)}
          value={previewIdx}
          disabled={previewCount <= 1}
          onChange={(e) => setPreviewIdx(Number(e.target.value))}
        />
        <button
          type="button"
          disabled={previewIdx >= previewCount - 1}
          onClick={() => setPreviewIdx((i) => Math.min(previewCount - 1, i + 1))}
          aria-label={app.t("app.nextPage")}
        >
          <Icon name="chevR" size={14} />
        </button>
        <span className="pm-pgcount">
          {previewCount > 0
            ? app.t(isSheetMode ? "print.previewSheetOf" : "print.previewPageOf", {
                cur: previewIdx + 1,
                total: previewCount,
              })
            : "0 / 0"}
        </span>
      </div>
    </fieldset>
  );
}

/** Thumbnail rendered by MuPDF with a local cache while the print dialog is open. */
function PreviewThumb({ page, style }: { page: number | null; style?: React.CSSProperties }) {
  const { doc } = useApp();
  const ref = useRef<HTMLCanvasElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the document's id and revision on purpose; the doc object can be replaced without its pages changing, and re-rendering then would only repeat the same work.
  useEffect(() => {
    if (page === null || !doc) return;
    let dead = false;
    const p = doc.info.pages[page];
    if (!p) return;
    const scale = Math.min(480 / Math.max(1, p.width), 480 / Math.max(1, p.height));
    engine
      .render(page, Math.max(0.2, Math.min(1.5, scale)))
      .then((img) => {
        if (dead || !ref.current) return;
        ref.current.width = img.width;
        ref.current.height = img.height;
        ref.current
          .getContext("2d")!
          .putImageData(new ImageData(new Uint8ClampedArray(img.rgba), img.width, img.height), 0, 0);
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [page, doc?.id, doc?.rev]);

  if (page === null) return null;
  return <canvas ref={ref} className="pm-canvas" style={style} />;
}
