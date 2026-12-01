import { localeTag } from "../../../shared/i18n.ts";
import { engine, type MarginPos, type RGB } from "../api.ts";
import { makeStamp, prepareImages, stampPresets } from "../images.ts";
import { STAMP_NAME_KEY, store, stored } from "../state/storage.ts";
import { allPages, type App } from "./shared.ts";

// ---------- header, footer and numbering ----------

export const SIZES = ["8", "9", "10", "11", "12", "14"].map((s) => ({ value: s, label: `${s} pt` }));

export async function headerFooter(a: App): Promise<void> {
  const { t } = a;
  const cell = (id: MarginPos, label: string) => ({ id, label, type: "text" as const, value: "", span: 2 as const });
  const v = await a.askForm({
    title: t("feat.hfTitle"),
    okLabel: t("feat.hfOk"),
    message: t("feat.hfTokens"),
    fields: [
      cell("tl", t("feat.hfTl")),
      cell("tc", t("feat.hfTc")),
      cell("tr", t("feat.hfTr")),
      cell("bl", t("feat.hfBl")),
      cell("bc", t("feat.hfBc")),
      cell("br", t("feat.hfBr")),
      { id: "size", label: t("feat.fontSize"), type: "select", value: "10", options: SIZES, span: 3 },
      { id: "skip", label: t("feat.hfSkipCover"), type: "checkbox", value: false, span: 3 },
    ],
    validate: (f) =>
      (["tl", "tc", "tr", "bl", "bc", "br"] as const).some((k) => String(f[k]).trim()) ? null : t("feat.hfNeedOne"),
  });
  if (!v) return;
  const items = (["tl", "tc", "tr", "bl", "bc", "br"] as MarginPos[])
    .map((pos) => ({ pos, text: String(v[pos]) }))
    .filter((it) => it.text.trim());
  const skip = !!v.skip && a.doc!.info.pageCount > 1;
  await a.mutate(t("common.applying"), () =>
    engine.addHeaderFooter({
      items,
      size: Number(v.size),
      pages: skip ? allPages(a).slice(1) : undefined,
      startAt: skip ? 2 : 1,
    }),
  );
}

export async function numberPages(a: App): Promise<void> {
  const { t } = a;
  const v = await a.askForm({
    title: t("feat.numTitle"),
    okLabel: t("feat.numOk"),
    fields: [
      {
        id: "pos",
        label: t("feat.pos"),
        type: "select",
        value: "bc",
        span: 3,
        options: [
          { value: "bc", label: t("feat.posBc") },
          { value: "br", label: t("feat.posBr") },
          { value: "bl", label: t("feat.posBl") },
          { value: "tc", label: t("feat.posTc") },
          { value: "tr", label: t("feat.posTr") },
          { value: "tl", label: t("feat.posTl") },
        ],
      },
      {
        id: "fmt",
        label: t("feat.format"),
        type: "select",
        value: "{p}",
        span: 3,
        options: [
          { value: "{p}", label: "1" },
          { value: t("feat.numFmtPage"), label: t("feat.numFmtPageLbl") },
          { value: "{p} / {n}", label: "1 / 10" },
          { value: t("feat.numFmtOf"), label: t("feat.numFmtOfLbl") },
        ],
      },
      { id: "start", label: t("feat.startNum"), type: "number", value: "1", span: 2 },
      { id: "size", label: t("feat.fontSize"), type: "select", value: "10", options: SIZES, span: 2 },
      { id: "skip", label: t("feat.skipCover"), type: "checkbox", value: false, span: 2 },
    ],
    validate: (f) => (/^\d{1,6}$/.test(String(f.start).trim()) ? null : t("feat.startNumErr")),
  });
  if (!v) return;
  const skip = !!v.skip && a.doc!.info.pageCount > 1;
  const start = Number(String(v.start).trim());
  await a.mutate(t("feat.numbering"), () =>
    engine.addHeaderFooter({
      items: [{ pos: v.pos as MarginPos, text: String(v.fmt) }],
      size: Number(v.size),
      pages: skip ? allPages(a).slice(1) : undefined,
      startAt: skip ? start + 1 : start,
    }),
  );
}

// ---------- watermark ----------

const WM_COLORS: Record<string, RGB> = { gray: [0.55, 0.55, 0.55], red: [0.85, 0.1, 0.1], blue: [0.1, 0.3, 0.8] };

export async function watermark(a: App): Promise<void> {
  const { t } = a;
  const v = await a.askForm({
    title: t("feat.wmTitle"),
    okLabel: t("feat.wmOk"),
    fields: [
      { id: "text", label: t("feat.wmText"), type: "text", value: t("feat.wmDefault") },
      {
        id: "angle",
        label: t("feat.wmDir"),
        type: "select",
        value: "45",
        span: 3,
        options: [
          { value: "45", label: t("feat.wmDiag") },
          { value: "0", label: t("feat.wmHoriz") },
        ],
      },
      {
        id: "opacity",
        label: t("feat.wmOpacity"),
        type: "select",
        value: "0.18",
        span: 3,
        options: [
          { value: "0.1", label: t("feat.wmOp01") },
          { value: "0.18", label: t("feat.wmOp018") },
          { value: "0.3", label: t("feat.wmOp03") },
          { value: "0.5", label: t("feat.wmOp05") },
        ],
      },
      {
        id: "color",
        label: t("feat.color"),
        type: "select",
        value: "gray",
        span: 3,
        options: [
          { value: "gray", label: t("feat.colorGray") },
          { value: "red", label: t("feat.colorRed") },
          { value: "blue", label: t("feat.colorBlue") },
        ],
      },
      {
        id: "layer",
        label: t("feat.wmLayer"),
        type: "select",
        value: "over",
        span: 3,
        options: [
          { value: "over", label: t("feat.wmOver") },
          { value: "behind", label: t("feat.wmBehind") },
        ],
      },
    ],
    validate: (f) => (String(f.text).trim() ? null : t("feat.wmTextErr")),
  });
  if (!v) return;
  await a.mutate(t("feat.wmBusy"), () =>
    engine.addWatermark({
      text: String(v.text).trim(),
      angle: Number(v.angle),
      opacity: Number(v.opacity),
      color: WM_COLORS[String(v.color)] ?? WM_COLORS.gray,
      behind: v.layer === "behind",
    }),
  );
}

// ---------- stamps ----------

export async function chooseStamp(a: App): Promise<void> {
  const { t, lang } = a;
  const presets = stampPresets(lang);
  const name = stored(STAMP_NAME_KEY) ?? "";
  const v = await a.askForm({
    title: t("feat.stampTitle"),
    okLabel: t("feat.stampOk"),
    message: t("feat.stampMsg"),
    fields: [
      {
        id: "preset",
        label: t("feat.stampModel"),
        type: "select",
        value: "approved",
        span: 3,
        options: [
          ...presets.map((p) => ({ value: p.id, label: p.text })),
          { value: "custom", label: t("feat.otherText") },
        ],
      },
      {
        id: "custom",
        label: t("feat.stampCustom"),
        type: "text",
        value: "",
        span: 3,
        showIf: (f) => f.preset === "custom",
      },
      { id: "date", label: t("feat.stampDate"), type: "checkbox", value: true, span: 3 },
      {
        id: "name",
        label: t("feat.stampName"),
        type: "text",
        value: name,
        span: 3,
        placeholder: t("feat.stampNamePh"),
      },
    ],
    validate: (f) => (f.preset === "custom" && !String(f.custom).trim() ? t("feat.stampErr") : null),
  });
  if (!v) return;
  const preset = presets.find((p) => p.id === v.preset);
  const tag = localeTag(lang);
  const text = (preset?.text ?? String(v.custom).trim()).toLocaleUpperCase(tag).slice(0, 40);
  const who = String(v.name).trim();
  store(STAMP_NAME_KEY, who);
  const sub = [v.date ? new Date().toLocaleDateString(tag) : "", who].filter(Boolean).join(" · ");
  a.setStamp(makeStamp(text, preset?.color ?? "#1f5fbf", sub));
  a.setView("read");
  a.setTool("stamp");
}

// ---------- remove watermark ----------

export async function removeWatermarks(a: App): Promise<void> {
  const { t } = a;
  const r = await a.task(t("feat.remWmBusy"), () => engine.removeWatermarks());
  if (!r) return;
  if (!r.removed) {
    a.notify(t("feat.remWmNone"));
    return;
  }
  await a.mutate("…", async () => r.info);
  a.notify(t("feat.remWmDone", { n: r.pages }));
}

// ---------- image over the page ----------

export async function chooseOverlayImage(a: App): Promise<void> {
  const { t } = a;
  const [f] = await window.papyrus.openDialog({ title: t("feat.overlayTitle"), images: true });
  if (!f) return;
  await a.task(t("feat.overlayBusy"), async () => {
    const [bytes] = await prepareImages([f], a.lang);
    const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
    a.setOverlayImg({ bytes, width: img.naturalWidth || 200, height: img.naturalHeight || 200, name: f.name });
    a.setView("read");
    a.setTool("overlayimg");
    a.notify(t("feat.overlayReady", { name: f.name }));
  });
}
