import { engine, type RedactPatternId } from "../api.ts";
import type { App } from "./shared.ts";

// ---------- smart redaction (LGPD and patterns) ----------

export async function smartRedact(a: App): Promise<void> {
  const { t } = a;
  const v = await a.askForm({
    title: t("feat.sredTitle"),
    okLabel: t("feat.sredOk"),
    message: t("feat.sredMsg"),
    fields: [
      { id: "cpf", label: "CPF", type: "checkbox", value: true, span: 2 },
      { id: "cnpj", label: "CNPJ", type: "checkbox", value: true, span: 2 },
      { id: "email", label: t("feat.sredEmail"), type: "checkbox", value: true, span: 2 },
      { id: "phone", label: t("feat.sredPhone"), type: "checkbox", value: false, span: 2 },
      { id: "cep", label: "CEP", type: "checkbox", value: false, span: 2 },
      { id: "rg", label: "RG", type: "checkbox", value: false, span: 2 },
      { id: "card", label: t("feat.sredCard"), type: "checkbox", value: false, span: 3 },
      { id: "applyNow", label: t("feat.sredApplyNow"), type: "checkbox", value: false, span: 3 },
      {
        id: "custom",
        label: t("feat.sredCustom"),
        type: "text",
        value: "",
        span: 3,
        placeholder: t("feat.sredCustomPh"),
      },
      { id: "isRegex", label: t("feat.sredRegex"), type: "checkbox", value: false, span: 3 },
      {
        id: "overlayPreset",
        label: t("feat.sredOverlay"),
        type: "select",
        value: "LGPD",
        span: 3,
        options: [
          { value: "", label: t("feat.sredOverlayNone") },
          { value: "LGPD", label: "LGPD" },
          { value: "{tipo}", label: t("feat.sredOverlayType") },
          { value: t("feat.wmDefault"), label: t("feat.wmDefault") },
          { value: "custom", label: t("feat.otherText") },
        ],
      },
      {
        id: "overlayCustom",
        label: t("feat.sredOverlayCustom"),
        type: "text",
        value: "",
        span: 3,
        showIf: (f) => f.overlayPreset === "custom",
        placeholder: t("feat.sredOverlayCustomPh"),
      },
    ],
    validate: (f) => {
      const anyPat = !!(f.cpf || f.cnpj || f.email || f.phone || f.cep || f.rg || f.card);
      if (!anyPat && !String(f.custom).trim()) return t("feat.sredErrEmpty");
      return null;
    },
  });
  if (!v) return;
  const patterns = (["cpf", "cnpj", "email", "phone", "cep", "rg", "card"] as RedactPatternId[]).filter((k) => !!v[k]);
  const overlayText = v.overlayPreset === "custom" ? String(v.overlayCustom).trim() : String(v.overlayPreset);
  const res = await a.task(t("feat.sredBusy"), () =>
    engine.redactByPatterns({
      patterns,
      customQuery: String(v.custom).trim() || undefined,
      isRegex: !!v.isRegex,
      overlayText: overlayText || undefined,
    }),
  );
  if (!res) return;
  if (!res.marked) {
    a.notify(t("feat.sredNone"));
    return;
  }
  await a.mutate("…", async () => res.info);
  const summary = Object.entries(res.byLabel)
    .map(([k, n]) => `${k}: ${n}`)
    .join(" · ");
  if (v.applyNow) {
    const applied = await a.task(t("feat.sredApplying"), () => engine.applyAllRedactions());
    if (applied) {
      await a.mutate("…", async () => applied.info);
      a.notify(t("feat.sredApplied", { marked: res.marked, pages: applied.pages, summary }));
    }
    return;
  }
  a.setView("read");
  a.setTool("redact");
  a.notify(t("feat.sredMarked", { marked: res.marked, pages: res.pages, summary }));
}
