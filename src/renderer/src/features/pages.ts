import { engine, type MarginPos, type PageLabelRule, type PageLabelStyle } from "../api.ts";
import { SIZES } from "./decorate.ts";
import { allPages, type App } from "./shared.ts";

// ---------- crop and standardise pages ----------

const MM_TO_PT = 72 / 25.4;

export async function cropPages(a: App): Promise<void> {
  const { t } = a;
  const sel = a.view === "organize" && a.selectedPages.length ? [...a.selectedPages].sort((x, y) => x - y) : null;
  const n = a.doc!.info.pageCount;
  const v = await a.askForm({
    title: t("feat.cropTitle"),
    okLabel: t("feat.cropOk"),
    message: t("feat.cropMsg"),
    fields: [
      {
        id: "which",
        label: t("feat.applyTo"),
        type: "select",
        value: sel ? "sel" : "cur",
        options: [
          { value: "cur", label: t("feat.curPage", { n: a.page + 1 }) },
          ...(sel ? [{ value: "sel", label: t("feat.selPages", { n: sel.length }) }] : []),
          ...(n > 1 ? [{ value: "all", label: t("feat.allPagesSimple", { n }) }] : []),
        ],
      },
      { id: "top", label: t("feat.cropTop"), type: "number", value: "10", span: 3 },
      { id: "bottom", label: t("feat.cropBottom"), type: "number", value: "10", span: 3 },
      { id: "left", label: t("feat.cropLeft"), type: "number", value: "10", span: 3 },
      { id: "right", label: t("feat.cropRight"), type: "number", value: "10", span: 3 },
    ],
    validate: (f) => {
      const vals = ["top", "bottom", "left", "right"].map((k) => Number(String(f[k]).replace(",", ".")));
      if (vals.some((x) => Number.isNaN(x) || x < 0 || x > 200)) return t("feat.cropErrRange");
      if (vals.every((x) => x === 0)) return t("feat.cropErrZero");
      return null;
    },
  });
  if (!v) return;
  const pages = v.which === "all" ? allPages(a) : v.which === "sel" && sel ? sel : [a.page];
  const mm = (k: string) => Number(String(v[k]).replace(",", ".")) * MM_TO_PT;
  const ok = await a.mutate(t("feat.cropBusy"), () =>
    engine.cropPages(pages, {
      top: mm("top"),
      right: mm("right"),
      bottom: mm("bottom"),
      left: mm("left"),
    }),
  );
  if (ok) a.notify(t("feat.cropDone", { n: pages.length }));
}

export async function normalizeSizes(a: App): Promise<void> {
  const { t } = a;
  const sel = a.view === "organize" && a.selectedPages.length ? [...a.selectedPages].sort((x, y) => x - y) : null;
  const n = a.doc!.info.pageCount;
  const v = await a.askForm({
    title: t("feat.normTitle"),
    okLabel: t("feat.normOk"),
    message: t("feat.normMsg"),
    fields: [
      {
        id: "target",
        label: t("feat.normTarget"),
        type: "select",
        value: "A4",
        span: 3,
        options: [
          { value: "A4", label: t("feat.sizeA4") },
          { value: "Letter", label: t("feat.sizeLetter") },
        ],
      },
      {
        id: "which",
        label: t("feat.applyTo"),
        type: "select",
        value: "all",
        span: 3,
        options: [
          { value: "all", label: t("feat.allPagesSimple", { n }) },
          ...(sel ? [{ value: "sel", label: t("feat.selShort", { n: sel.length }) }] : []),
          { value: "cur", label: t("feat.onlyPage", { n: a.page + 1 }) },
        ],
      },
    ],
  });
  if (!v) return;
  const pages = v.which === "cur" ? [a.page] : v.which === "sel" && sel ? sel : allPages(a);
  const target = v.target as "A4" | "Letter";
  const ok = await a.mutate(t("feat.normBusy"), () => engine.normalizePageSizes(pages, target));
  if (ok) a.notify(t("feat.normDone", { n: pages.length, target: target === "A4" ? "A4" : t("state.imgOptLetter") }));
}

// ---------- Bates numbering ----------

export async function batesNumbering(a: App): Promise<void> {
  const { t } = a;
  const v = await a.askForm({
    title: t("feat.batesTitle"),
    okLabel: t("feat.batesOk"),
    message: t("feat.batesMsg"),
    fields: [
      {
        id: "prefix",
        label: t("feat.batesPrefix"),
        type: "text",
        value: "PROC-",
        span: 2,
        placeholder: t("feat.batesPrefixPh"),
      },
      { id: "start", label: t("feat.batesStart"), type: "number", value: "1", span: 2 },
      {
        id: "digits",
        label: t("feat.batesDigits"),
        type: "select",
        value: "6",
        span: 2,
        options: [
          { value: "4", label: "4 (0001)" },
          { value: "5", label: "5 (00001)" },
          { value: "6", label: "6 (000001)" },
          { value: "8", label: "8 (00000001)" },
        ],
      },
      {
        id: "suffix",
        label: t("feat.batesSuffix"),
        type: "text",
        value: "",
        span: 3,
        placeholder: t("feat.batesSuffixPh"),
      },
      {
        id: "pos",
        label: t("feat.pos"),
        type: "select",
        value: "br",
        span: 3,
        options: [
          { value: "br", label: t("feat.posBr") },
          { value: "bc", label: t("feat.posBc") },
          { value: "bl", label: t("feat.posBl") },
          { value: "tr", label: t("feat.posTr") },
          { value: "tc", label: t("feat.posTc") },
          { value: "tl", label: t("feat.posTl") },
        ],
      },
      { id: "size", label: t("feat.size"), type: "select", value: "10", options: SIZES, span: 3 },
      { id: "skip", label: t("feat.batesSkipCover"), type: "checkbox", value: false, span: 3 },
    ],
    validate: (f) => (/^\d{1,9}$/.test(String(f.start).trim()) ? null : t("feat.batesStartErr")),
  });
  if (!v) return;
  const skip = !!v.skip && a.doc!.info.pageCount > 1;
  const start = Number(String(v.start).trim());
  const digits = Number(v.digits);
  const res = await a.task(t("feat.batesBusy"), () =>
    engine.addBatesNumbering({
      prefix: String(v.prefix),
      suffix: String(v.suffix),
      startNumber: start,
      digits,
      pos: v.pos as MarginPos,
      size: Number(v.size),
      pages: skip ? allPages(a).slice(1) : undefined,
    }),
  );
  if (!res) return;
  await a.mutate("…", async () => res.info);
  const first = `${v.prefix}${String(start).padStart(digits, "0")}${v.suffix}`;
  const last = `${v.prefix}${String(res.nextNumber - 1).padStart(digits, "0")}${v.suffix}`;
  a.notify(t("feat.batesDone", { first, last }));
}

// ---------- page labels (/PageLabels) ----------

function labelStyles(a: App): { value: PageLabelStyle; label: string }[] {
  const { t } = a;
  return [
    { value: "D", label: t("feat.plblStyleD") },
    { value: "r", label: t("feat.plblStyler") },
    { value: "R", label: t("feat.plblStyleR") },
    { value: "a", label: t("feat.plblStylea") },
    { value: "A", label: t("feat.plblStyleA") },
    { value: "none", label: t("feat.plblStyleNone") },
  ];
}

export async function pageLabels(a: App): Promise<void> {
  const { t } = a;
  const total = a.doc!.info.pageCount;
  const styles = labelStyles(a);
  const v = await a.askForm({
    title: t("feat.plblTitle"),
    okLabel: t("feat.plblOk"),
    message: t("feat.plblMsg"),
    fields: [
      {
        id: "mode",
        label: t("feat.plblScheme"),
        type: "select",
        value: "front",
        options: [
          { value: "front", label: t("feat.plblFrontBody") },
          { value: "single", label: t("feat.plblSingle") },
          { value: "clear", label: t("feat.plblClear") },
        ],
      },
      {
        id: "frontStyle",
        label: t("feat.plblFrontStyle"),
        type: "select",
        value: "r",
        span: 3,
        showIf: (f) => f.mode !== "clear",
        options: styles,
      },
      {
        id: "frontPrefix",
        label: t("feat.plblFrontPrefix"),
        type: "text",
        value: "",
        span: 3,
        showIf: (f) => f.mode !== "clear",
        placeholder: t("feat.plblFrontPrefixPh"),
      },
      {
        id: "bodyPage",
        label: t("feat.plblBodyPage"),
        type: "number",
        value: String(Math.min(2, total)),
        span: 2,
        showIf: (f) => f.mode === "front",
      },
      {
        id: "bodyStyle",
        label: t("feat.plblBodyStyle"),
        type: "select",
        value: "D",
        span: 2,
        showIf: (f) => f.mode === "front",
        options: styles,
      },
      {
        id: "bodyStart",
        label: t("feat.plblBodyStart"),
        type: "number",
        value: "1",
        span: 2,
        showIf: (f) => f.mode === "front",
      },
      {
        id: "bodyPrefix",
        label: t("feat.plblBodyPrefix"),
        type: "text",
        value: "",
        span: 6,
        showIf: (f) => f.mode === "front",
        placeholder: t("feat.plblBodyPrefixPh"),
      },
    ],
    validate: (f) => {
      if (f.mode === "front") {
        const bp = Number(String(f.bodyPage).trim());
        if (!Number.isInteger(bp) || bp < 2 || bp > total) return t("feat.plblErrPage", { total });
        const bs = Number(String(f.bodyStart).trim());
        if (!Number.isInteger(bs) || bs < 1) return t("feat.plblErrStart");
      }
      return null;
    },
  });
  if (!v) return;
  if (v.mode === "clear") {
    const ok = await a.mutate(t("feat.plblClearing"), () => engine.clearPageLabels());
    if (ok) a.notify(t("feat.plblCleared"));
    return;
  }
  const rules: PageLabelRule[] = [
    { startPage: 0, style: v.frontStyle as PageLabelStyle, prefix: String(v.frontPrefix), startAt: 1 },
  ];
  if (v.mode === "front") {
    rules.push({
      startPage: Number(String(v.bodyPage).trim()) - 1,
      style: v.bodyStyle as PageLabelStyle,
      prefix: String(v.bodyPrefix),
      startAt: Number(String(v.bodyStart).trim()),
    });
  }
  const ok = await a.mutate(t("feat.plblBusy"), () => engine.setPageLabelRules(rules));
  if (ok) a.notify(t("feat.plblDone"));
}
