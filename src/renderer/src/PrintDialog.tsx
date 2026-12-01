// Foxit-style print dialog with an interactive live preview.
import { useEffect, useState } from "react";
import { defaultPrintOptions, type PrinterInfo, type PrintJobOptions } from "../../shared/print-types.ts";
import { engine } from "./api.ts";
import { Icon } from "./icons.tsx";
import { PrintOptions } from "./print/PrintOptions.tsx";
import { PrintPreview } from "./print/PrintPreview.tsx";
import { usePrintPreview } from "./print/use-print-preview.ts";
import { useApp } from "./state.tsx";

export function PrintDialog({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const doc = app.doc!;
  const total = doc.info.pageCount;

  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [opts, setOpts] = useState<PrintJobOptions>(() => defaultPrintOptions(app.page, ""));
  const [err, setErr] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  // Loads the real printers installed in Windows
  useEffect(() => {
    window.papyrus
      .getPrinters()
      .then((list) => {
        setPrinters(list);
        const def = list.find((p) => p.isDefault) ?? list[0];
        if (def) setOpts((o) => (o.printer ? o : { ...o, printer: def.name }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !printing) onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose, printing]);

  const set = <K extends keyof PrintJobOptions>(key: K, val: PrintJobOptions[K]) => {
    setOpts((old) => ({ ...old, [key]: val }));
    setErr(null);
  };

  const preview = usePrintPreview(app, opts);
  const { pages } = preview;

  const doPrint = async (systemDialog = false) => {
    if (!pages.length) {
      setErr(app.t("print.invalidRange"));
      return;
    }
    setPrinting(true);
    try {
      const r = await app.executePrint({ ...opts, systemDialog });
      if (r?.ok) {
        app.notify(app.t("print.sent", { n: r.pages }));
        onClose();
      }
    } finally {
      setPrinting(false);
    }
  };

  const summarizeComments = async () => {
    const path = await window.papyrus.saveDialog(`${doc.name.replace(/\.pdf$/i, "")}_comentarios.pdf`, "pdf");
    if (!path) return;
    await app.task(`${app.t("print.summarizeComments")}…`, async () => {
      await engine.saveCommentsSummary(path, "pdf");
      app.notify(app.t("state.savedIn", { target: path }));
    });
  };

  return (
    <div
      className="modal-bg"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !printing) onClose();
      }}
    >
      <div className="modal print-modal" role="dialog" aria-modal="true" aria-label={app.t("print.title")}>
        <header className="pm-head">
          <div className="pm-title">
            <Icon name="print" size={18} />
            <h2>{app.t("print.title")}</h2>
          </div>
          <button
            type="button"
            className="pm-close"
            onClick={onClose}
            disabled={printing}
            aria-label={app.t("common.close")}
          >
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="pm-body">
          <PrintOptions
            opts={opts}
            setOpts={setOpts}
            set={set}
            printers={printers}
            printing={printing}
            total={total}
            doPrint={doPrint}
            summarizeComments={summarizeComments}
          />

          <PrintPreview opts={opts} preview={preview} />
        </div>

        {err && (
          <p className="form-error pm-err" role="alert">
            {err}
          </p>
        )}

        <footer className="pm-foot">
          <button type="button" className="pm-sec-btn" disabled={printing} onClick={() => doPrint(true)}>
            {app.t("print.systemDialog")}
          </button>
          <span className="grow" />
          <button
            type="button"
            className="primary"
            disabled={printing || pages.length === 0}
            onClick={() => doPrint(false)}
          >
            {app.t("print.okBtn")}
          </button>
          <button type="button" className="pm-sec-btn" disabled={printing} onClick={onClose}>
            {app.t("common.cancel")}
          </button>
        </footer>
      </div>
    </div>
  );
}
