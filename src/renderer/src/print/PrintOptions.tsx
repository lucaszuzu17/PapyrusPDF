import {
  PAPER_MM,
  type PaperSizeId,
  type PrinterInfo,
  type PrintOrientation,
  type PrintRangeMode,
  type PrintSubset,
  type PrintWhat,
} from "../../../shared/print-types.ts";
import { useApp } from "../state.tsx";
import { PrintHandling } from "./PrintHandling.tsx";
import type { PrintOptionsProps } from "./print-props.ts";

const PAPER_ORDER: PaperSizeId[] = ["A4", "Letter", "A3", "Legal", "A5"];

interface Props extends PrintOptionsProps {
  printers: PrinterInfo[];
  printing: boolean;
  total: number;
  doPrint: (systemDialog?: boolean) => Promise<void>;
  summarizeComments: () => Promise<void>;
}

/** Left + Middle columns (Foxit controls) */
export function PrintOptions({ opts, setOpts, set, printers, printing, total, doPrint, summarizeComments }: Props) {
  const app = useApp();
  const rangePlaceholder = `1-${total}`;

  return (
    <div className="pm-controls">
      {/* Top strip: Printer + Copies + Quick options */}
      <section className="pm-top">
        <div className="pm-row">
          <label className="pm-lbl" htmlFor="pm-printer">
            {app.t("print.printerName")}
          </label>
          <select
            id="pm-printer"
            className="pm-printer-sel"
            value={opts.printer}
            onChange={(e) => set("printer", e.target.value)}
          >
            {printers.length === 0 && <option value="">{app.t("print.defaultPrinter")}</option>}
            {printers.map((p) => (
              <option key={p.name} value={p.name}>
                {p.displayName}
                {p.isDefault ? " ★" : ""}
              </option>
            ))}
          </select>
          <button type="button" className="pm-sec-btn" disabled={printing} onClick={() => doPrint(true)}>
            {app.t("print.properties")}
          </button>
        </div>

        <div className="pm-row pm-quick">
          <label className="pm-lbl" htmlFor="pm-copies">
            {app.t("print.copies")}
          </label>
          <input
            id="pm-copies"
            type="number"
            min={1}
            max={99}
            className="pm-num"
            value={opts.copies}
            onChange={(e) => set("copies", Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
          />
          <label className="pm-chk">
            <input
              type="checkbox"
              checked={opts.collate}
              disabled={opts.copies <= 1}
              onChange={(e) => set("collate", e.target.checked)}
            />
            {app.t("print.collate")}
          </label>
          <label className="pm-chk">
            <input type="checkbox" checked={opts.grayscale} onChange={(e) => set("grayscale", e.target.checked)} />
            {app.t("print.grayscale")}
          </label>
          <label className="pm-chk">
            <input
              type="checkbox"
              checked={opts.printAsImage}
              onChange={(e) => set("printAsImage", e.target.checked)}
            />
            {app.t("print.asImage")}
          </label>
          <label className="pm-chk">
            <input type="checkbox" checked={opts.showBorder} onChange={(e) => set("showBorder", e.target.checked)} />
            {app.t("print.showBorder")}
          </label>
        </div>
      </section>

      {/* 2-column grid: Range + Both Sides; Handling + Orientation/Paper/Print What */}
      <div className="pm-grid">
        {/* Print Range */}
        <fieldset className="pm-box">
          <legend>{app.t("print.rangeGroup")}</legend>
          {(
            [
              ["view", "print.rangeView"],
              ["current", "print.rangeCurrent"],
              ["all", "print.rangeAll"],
            ] as [PrintRangeMode, Parameters<typeof app.t>[0]][]
          ).map(([val, k]) => (
            <label key={val} className="pm-radio">
              <input
                type="radio"
                name="pm-range"
                checked={opts.rangeMode === val}
                onChange={() => set("rangeMode", val)}
              />
              <span>{app.t(k)}</span>
            </label>
          ))}
          <div className="pm-custom-range">
            <label className="pm-radio">
              <input
                type="radio"
                name="pm-range"
                checked={opts.rangeMode === "custom"}
                onChange={() => set("rangeMode", "custom")}
              />
              <span>{app.t("print.rangeCustom")}</span>
            </label>
            <input
              type="text"
              value={opts.customRange}
              placeholder={rangePlaceholder}
              onFocus={() => set("rangeMode", "custom")}
              onChange={(e) => setOpts((o) => ({ ...o, rangeMode: "custom", customRange: e.target.value }))}
            />
            <span className="pm-muted">/ {total}</span>
          </div>
          <small className="pm-hint">{app.t("print.rangeExample")}</small>
          <div className="pm-inline-fld">
            <label htmlFor="pm-subset">{app.t("print.subset")}</label>
            <select id="pm-subset" value={opts.subset} onChange={(e) => set("subset", e.target.value as PrintSubset)}>
              <option value="all">{app.t("print.subsetAll")}</option>
              <option value="odd">{app.t("print.subsetOdd")}</option>
              <option value="even">{app.t("print.subsetEven")}</option>
            </select>
          </div>
          <label className="pm-chk">
            <input type="checkbox" checked={opts.reverse} onChange={(e) => set("reverse", e.target.checked)} />
            {app.t("print.reverse")}
          </label>
        </fieldset>

        {/* Both Sides + Auto-rotate + Centre */}
        <fieldset className="pm-box">
          <label className="pm-chk">
            <input type="checkbox" checked={opts.duplex} onChange={(e) => set("duplex", e.target.checked)} />
            {app.t("print.duplex")}
          </label>
          <div className="pm-indent">
            <label className={opts.duplex ? "pm-radio" : "pm-radio dis"}>
              <input
                type="radio"
                name="pm-duplex"
                disabled={!opts.duplex}
                checked={opts.duplexEdge === "long"}
                onChange={() => set("duplexEdge", "long")}
              />
              <span>{app.t("print.duplexLong")}</span>
            </label>
            <label className={opts.duplex ? "pm-radio" : "pm-radio dis"}>
              <input
                type="radio"
                name="pm-duplex"
                disabled={!opts.duplex}
                checked={opts.duplexEdge === "short"}
                onChange={() => set("duplexEdge", "short")}
              />
              <span>{app.t("print.duplexShort")}</span>
            </label>
          </div>
          <div className="pm-sep" />
          <label className="pm-chk">
            <input
              type="checkbox"
              checked={opts.autoRotate}
              disabled={opts.handling === "booklet"}
              onChange={(e) => set("autoRotate", e.target.checked)}
            />
            {app.t("print.autoRotate")}
          </label>
          <label className="pm-chk">
            <input
              type="checkbox"
              checked={opts.autoCenter}
              disabled={opts.handling !== "scale"}
              onChange={(e) => set("autoCenter", e.target.checked)}
            />
            {app.t("print.autoCenter")}
          </label>
        </fieldset>

        <PrintHandling opts={opts} setOpts={setOpts} set={set} />

        {/* Lower middle column: Orientation + Paper + Print What */}
        <div className="pm-stack">
          <fieldset className="pm-box">
            <legend>{app.t("print.orientationGroup")}</legend>
            <select
              value={opts.handling === "booklet" ? "landscape" : opts.orientation}
              disabled={opts.handling === "booklet"}
              onChange={(e) => set("orientation", e.target.value as PrintOrientation)}
            >
              <option value="auto">{app.t("print.orientAuto")}</option>
              <option value="portrait">{app.t("print.orientPortrait")}</option>
              <option value="landscape">{app.t("print.orientLandscape")}</option>
            </select>
          </fieldset>

          <fieldset className="pm-box">
            <legend>{app.t("print.paperSizeGroup")}</legend>
            <select
              value={opts.paperSize}
              disabled={opts.handling === "scale" && opts.choosePaperByPdfSize}
              onChange={(e) => set("paperSize", e.target.value as PaperSizeId)}
            >
              {PAPER_ORDER.map((id) => (
                <option key={id} value={id}>
                  {PAPER_MM[id].label}
                </option>
              ))}
            </select>
          </fieldset>

          <fieldset className="pm-box">
            <legend>{app.t("print.whatGroup")}</legend>
            <select value={opts.printWhat} onChange={(e) => set("printWhat", e.target.value as PrintWhat)}>
              <option value="docAndAnnots">{app.t("print.whatDocAnnots")}</option>
              <option value="docOnly">{app.t("print.whatDocOnly")}</option>
            </select>
            <button type="button" className="pm-sec-btn pm-full" onClick={summarizeComments}>
              {app.t("print.summarizeComments")}
            </button>
          </fieldset>
        </div>
      </div>
    </div>
  );
}
