import { type BatchAction, engine } from "../api.ts";
import { ocrLangOptions } from "../state/ocr-lang.ts";
import type { App } from "./shared.ts";

// ---------- batch actions (multi-step pipeline / Action Wizard) ----------

export async function batchProcess(a: App): Promise<void> {
  const { t } = a;
  const files = await window.papyrus.openDialog({ title: t("feat.batchOpen"), multi: true });
  if (!files.length) return;
  const paths = files.map((f) => f.path).filter((p): p is string => !!p);
  if (!paths.length) {
    a.notify(t("feat.batchNeedDisk"));
    return;
  }
  const v = await a.askForm({
    title: t("feat.batchTitle", { n: paths.length }),
    okLabel: t("feat.batchOk"),
    message: t("feat.batchMsg"),
    fields: [
      {
        id: "preset",
        label: t("feat.batchPreset"),
        type: "select",
        value: "custom",
        options: [
          { value: "custom", label: t("feat.batchPresetCustom") },
          { value: "send", label: t("feat.batchPresetSend") },
          { value: "protocol", label: t("feat.batchPresetProtocol") },
          { value: "lgpd", label: t("feat.batchPresetLgpd") },
        ],
      },
      {
        id: "doOcr",
        label: t("feat.batchStep1"),
        type: "checkbox",
        value: false,
        span: 3,
        showIf: (f) => f.preset === "custom",
      },
      {
        id: "doNorm",
        label: t("feat.batchStep2"),
        type: "checkbox",
        value: false,
        span: 3,
        showIf: (f) => f.preset === "custom",
      },
      {
        id: "doLgpd",
        label: t("feat.batchStep3"),
        type: "checkbox",
        value: false,
        span: 3,
        showIf: (f) => f.preset === "custom",
      },
      {
        id: "doSanitize",
        label: t("feat.batchStep4"),
        type: "checkbox",
        value: false,
        span: 3,
        showIf: (f) => f.preset === "custom",
      },
      {
        id: "doFlatten",
        label: t("feat.batchStep5"),
        type: "checkbox",
        value: false,
        span: 3,
        showIf: (f) => f.preset === "custom",
      },
      {
        id: "doWm",
        label: t("feat.batchStep6"),
        type: "checkbox",
        value: false,
        span: 3,
        showIf: (f) => f.preset === "custom",
      },
      {
        id: "doNum",
        label: t("feat.batchStep7"),
        type: "checkbox",
        value: false,
        span: 3,
        showIf: (f) => f.preset === "custom",
      },
      {
        id: "doBates",
        label: t("feat.batchStep8"),
        type: "checkbox",
        value: false,
        span: 3,
        showIf: (f) => f.preset === "custom",
      },
      {
        id: "doCompress",
        label: t("feat.batchStep9"),
        type: "checkbox",
        value: true,
        span: 6,
        showIf: (f) => f.preset === "custom",
      },
      {
        id: "langs",
        label: t("feat.batchOcrLang"),
        type: "select",
        value: a.ocrLang,
        span: 3,
        showIf: (f) => f.preset === "protocol" || (f.preset === "custom" && !!f.doOcr),
        options: ocrLangOptions(a.lang),
      },
      {
        id: "batesPrefix",
        label: t("feat.batchBatesPrefix"),
        type: "text",
        value: "PROC-",
        span: 3,
        showIf: (f) => f.preset === "protocol" || (f.preset === "custom" && !!f.doBates),
      },
      {
        id: "batesStart",
        label: t("feat.batchBatesStart"),
        type: "number",
        value: "1",
        span: 3,
        showIf: (f) => f.preset === "protocol" || (f.preset === "custom" && !!f.doBates),
      },
      {
        id: "wmText",
        label: t("feat.batchWmText"),
        type: "text",
        value: t("feat.wmDefault"),
        span: 3,
        showIf: (f) => f.preset === "custom" && !!f.doWm,
      },
      {
        id: "numFmt",
        label: t("feat.batchNumFmt"),
        type: "select",
        value: t("feat.numFmtOf"),
        span: 3,
        showIf: (f) => f.preset === "custom" && !!f.doNum,
        options: [
          { value: "{p}", label: "1" },
          { value: t("feat.numFmtPage"), label: t("feat.numFmtPageLbl") },
          { value: t("feat.numFmtOf"), label: t("feat.numFmtOfLbl") },
        ],
      },
      {
        id: "level",
        label: t("feat.batchLevel"),
        type: "select",
        value: "medium",
        span: 3,
        showIf: (f) => f.preset !== "custom" || !!f.doCompress,
        options: [
          { value: "light", label: t("feat.lvlLight") },
          { value: "medium", label: t("feat.lvlMed") },
          { value: "strong", label: t("feat.lvlStrong") },
        ],
      },
    ],
    validate: (f) => {
      if (f.preset === "custom") {
        const any = !!(
          f.doOcr ||
          f.doNorm ||
          f.doLgpd ||
          f.doSanitize ||
          f.doFlatten ||
          f.doWm ||
          f.doNum ||
          f.doBates ||
          f.doCompress
        );
        if (!any) return t("feat.batchErrNoStep");
        if (f.doWm && !String(f.wmText).trim()) return t("feat.wmTextErr");
      }
      if (
        (f.preset === "protocol" || (f.preset === "custom" && f.doBates)) &&
        !/^\d{1,9}$/.test(String(f.batesStart).trim())
      ) {
        return t("feat.batchErrBates");
      }
      return null;
    },
  });
  if (!v) return;
  const outDir = await window.papyrus.folderDialog();
  if (!outDir) return;

  const actions: BatchAction[] = [];
  const lvl = v.level as "light" | "medium" | "strong";
  if (v.preset === "send") {
    actions.push({ kind: "sanitize" }, { kind: "flatten" }, { kind: "compress", level: lvl });
  } else if (v.preset === "protocol") {
    actions.push(
      { kind: "ocr", langs: String(v.langs) },
      { kind: "normalize", target: "A4" },
      {
        kind: "bates",
        prefix: String(v.batesPrefix),
        startNumber: Number(String(v.batesStart).trim()),
        digits: 6,
        pos: "br",
        continuous: true,
      },
      { kind: "compress", level: lvl },
    );
  } else if (v.preset === "lgpd") {
    actions.push(
      { kind: "redactPatterns", patterns: ["cpf", "cnpj", "email"], overlayText: "LGPD" },
      { kind: "sanitize" },
      { kind: "compress", level: lvl },
    );
  } else {
    if (v.doOcr) actions.push({ kind: "ocr", langs: String(v.langs) });
    if (v.doNorm) actions.push({ kind: "normalize", target: "A4" });
    if (v.doLgpd) actions.push({ kind: "redactPatterns", patterns: ["cpf", "cnpj", "email"], overlayText: "LGPD" });
    if (v.doSanitize) actions.push({ kind: "sanitize" });
    if (v.doFlatten) actions.push({ kind: "flatten" });
    if (v.doWm) actions.push({ kind: "watermark", text: String(v.wmText).trim() });
    if (v.doNum) actions.push({ kind: "number", fmt: String(v.numFmt), pos: "bc" });
    if (v.doBates)
      actions.push({
        kind: "bates",
        prefix: String(v.batesPrefix),
        startNumber: Number(String(v.batesStart).trim()),
        digits: 6,
        pos: "br",
        continuous: true,
      });
    if (v.doCompress) actions.push({ kind: "compress", level: lvl });
  }

  const r = await a.task(t("feat.batchBusy", { steps: actions.length, files: paths.length }), () =>
    engine.batchProcess(paths, outDir, actions, t("feat.batchProcessedSuffix")),
  );
  if (!r) return;
  const bates = r.batesEnd !== undefined ? t("feat.batchBatesNote", { end: r.batesEnd }) : "";
  const err = r.failed.length
    ? t("feat.batchErrNote", { n: r.failed.length, file: r.failed[0].file, err: r.failed[0].error })
    : "";
  const sigNote = r.signedBroken?.length ? ` ${t("feat.batchSignedBroken", { n: r.signedBroken.length })}` : "";
  a.notify(`${t("feat.batchDone", { ok: r.processed, total: paths.length, dir: outDir, bates, err })}${sigNote}`);
}
