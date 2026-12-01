import type {
  BookletBinding,
  BookletSubset,
  MultipleOrder,
  PrintHandlingMode,
  PrintScaleMode,
} from "../../../shared/print-types.ts";
import { useApp } from "../state.tsx";
import type { PrintOptionsProps } from "./print-props.ts";

/** Print Handling (4 Foxit tabs!) */
export function PrintHandling({ opts, setOpts, set }: PrintOptionsProps) {
  const app = useApp();
  return (
    <fieldset className="pm-box pm-handling">
      <legend>{app.t("print.handlingGroup")}</legend>
      <div className="pm-mode-tabs" role="tablist">
        {(
          [
            ["scale", "print.modeScale"],
            ["poster", "print.modePoster"],
            ["multiple", "print.modeMultiple"],
            ["booklet", "print.modeBooklet"],
          ] as [PrintHandlingMode, Parameters<typeof app.t>[0]][]
        ).map(([m, k]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={opts.handling === m}
            className={opts.handling === m ? "pm-mtab on" : "pm-mtab"}
            onClick={() => set("handling", m)}
          >
            {app.t(k)}
          </button>
        ))}
      </div>

      {opts.handling === "scale" && (
        <div className="pm-mode-body">
          {(
            [
              ["none", "print.scaleNone"],
              ["fit", "print.scaleFit"],
              ["shrink", "print.scaleShrink"],
            ] as [PrintScaleMode, Parameters<typeof app.t>[0]][]
          ).map(([m, k]) => (
            <label key={m} className="pm-radio">
              <input type="radio" name="pm-scale" checked={opts.scaleMode === m} onChange={() => set("scaleMode", m)} />
              <span>{app.t(k)}</span>
            </label>
          ))}
          <div className="pm-custom-scale">
            <label className="pm-radio">
              <input
                type="radio"
                name="pm-scale"
                checked={opts.scaleMode === "custom"}
                onChange={() => set("scaleMode", "custom")}
              />
              <span>{app.t("print.scaleCustom")}</span>
            </label>
            <input
              type="number"
              min={10}
              max={400}
              className="pm-num"
              value={opts.customScale}
              onFocus={() => set("scaleMode", "custom")}
              onChange={(e) =>
                setOpts((o) => ({
                  ...o,
                  scaleMode: "custom",
                  customScale: Math.max(10, Math.min(400, Number(e.target.value) || 100)),
                }))
              }
            />
            <span className="pm-muted">%</span>
          </div>
          <label className="pm-chk">
            <input
              type="checkbox"
              checked={opts.choosePaperByPdfSize}
              onChange={(e) => set("choosePaperByPdfSize", e.target.checked)}
            />
            {app.t("print.choosePaperByPdf")}
          </label>
        </div>
      )}

      {opts.handling === "poster" && (
        <div className="pm-mode-body">
          <div className="pm-inline-fld">
            <label htmlFor="pm-tscale">{app.t("print.tileScale")}</label>
            <input
              id="pm-tscale"
              type="number"
              min={25}
              max={400}
              className="pm-num"
              value={opts.tileScale}
              onChange={(e) => set("tileScale", Math.max(25, Math.min(400, Number(e.target.value) || 100)))}
            />
          </div>
          <div className="pm-inline-fld">
            <label htmlFor="pm-tover">{app.t("print.tileOverlap")}</label>
            <input
              id="pm-tover"
              type="number"
              min={0}
              max={50}
              className="pm-num"
              value={opts.tileOverlapMm}
              onChange={(e) => set("tileOverlapMm", Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
            />
          </div>
          <label className="pm-chk">
            <input
              type="checkbox"
              checked={opts.tileCutMarks}
              onChange={(e) => set("tileCutMarks", e.target.checked)}
            />
            {app.t("print.tileCutMarks")}
          </label>
        </div>
      )}

      {opts.handling === "multiple" && (
        <div className="pm-mode-body">
          <div className="pm-inline-fld">
            <label htmlFor="pm-pps">{app.t("print.pagesPerSheet")}</label>
            <select
              id="pm-pps"
              value={String(opts.pagesPerSheet)}
              onChange={(e) => set("pagesPerSheet", Number(e.target.value) as 2 | 4 | 6 | 9 | 16)}
            >
              {[2, 4, 6, 9, 16].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="pm-inline-fld">
            <label htmlFor="pm-mord">{app.t("print.pageOrder")}</label>
            <select
              id="pm-mord"
              value={opts.multipleOrder}
              onChange={(e) => set("multipleOrder", e.target.value as MultipleOrder)}
            >
              <option value="horizontal">{app.t("print.orderH")}</option>
              <option value="horizontalRev">{app.t("print.orderHRev")}</option>
              <option value="vertical">{app.t("print.orderV")}</option>
            </select>
          </div>
          <label className="pm-chk">
            <input
              type="checkbox"
              checked={opts.multipleBorder}
              onChange={(e) => set("multipleBorder", e.target.checked)}
            />
            {app.t("print.pageBorder")}
          </label>
        </div>
      )}

      {opts.handling === "booklet" && (
        <div className="pm-mode-body">
          <div className="pm-inline-fld">
            <label htmlFor="pm-bsub">{app.t("print.bookletSubset")}</label>
            <select
              id="pm-bsub"
              value={opts.bookletSubset}
              onChange={(e) => set("bookletSubset", e.target.value as BookletSubset)}
            >
              <option value="both">{app.t("print.bookletBoth")}</option>
              <option value="front">{app.t("print.bookletFront")}</option>
              <option value="back">{app.t("print.bookletBack")}</option>
            </select>
          </div>
          <div className="pm-inline-fld">
            <label htmlFor="pm-bbind">{app.t("print.bookletBinding")}</label>
            <select
              id="pm-bbind"
              value={opts.bookletBinding}
              onChange={(e) => set("bookletBinding", e.target.value as BookletBinding)}
            >
              <option value="left">{app.t("print.bindingLeft")}</option>
              <option value="right">{app.t("print.bindingRight")}</option>
            </select>
          </div>
        </div>
      )}
    </fieldset>
  );
}
