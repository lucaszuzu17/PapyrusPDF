import { engine } from "../api.ts";
import { allPages, type App, base, fileName, size } from "./shared.ts";

// ---------- export pages as images ----------

export async function exportImages(a: App): Promise<void> {
  const { t } = a;
  const n = a.doc!.info.pageCount;
  const sel = a.view === "organize" && a.selectedPages.length ? [...a.selectedPages].sort((x, y) => x - y) : null;
  const v = await a.askForm({
    title: t("feat.expImgTitle"),
    okLabel: t("feat.expImgOk"),
    fields: [
      {
        id: "which",
        label: t("feat.whichPages"),
        type: "select",
        value: sel ? "sel" : "cur",
        options: [
          { value: "cur", label: t("feat.curPage", { n: a.page + 1 }) },
          ...(sel ? [{ value: "sel", label: t("feat.selPages", { n: sel.length }) }] : []),
          ...(n > 1 ? [{ value: "all", label: t("feat.allPagesFiles", { n }) }] : []),
        ],
      },
      {
        id: "fmt",
        label: t("feat.format"),
        type: "select",
        value: "png",
        span: 3,
        options: [
          { value: "png", label: t("feat.fmtPng") },
          { value: "jpg", label: t("feat.fmtJpg") },
        ],
      },
      {
        id: "dpi",
        label: t("feat.dpi"),
        type: "select",
        value: "150",
        span: 3,
        options: [
          { value: "96", label: t("feat.dpi96") },
          { value: "150", label: t("feat.dpi150") },
          { value: "300", label: t("feat.dpi300") },
        ],
      },
    ],
  });
  if (!v) return;
  const fmt = v.fmt as "png" | "jpg",
    dpi = Number(v.dpi);
  const pages = v.which === "all" ? allPages(a) : v.which === "sel" && sel ? sel : [a.page];
  if (pages.length === 1) {
    const path = await window.papyrus.saveDialog(`${base(a)}_p${pages[0] + 1}.${fmt}`, fmt);
    if (!path) return;
    await a.task(t("feat.exporting"), async () => {
      await window.papyrus.writeFile(path, await engine.pageImage(pages[0], dpi, fmt));
      a.notify(t("feat.expImgOneDone", { n: pages[0] + 1, path }));
    });
    return;
  }
  const dir = await window.papyrus.folderDialog();
  if (!dir) return;
  await a.task(t("feat.expImgManyBusy"), async () => {
    const out = await engine.exportImages(dir, base(a), pages, dpi, fmt);
    a.notify(t("feat.expImgManyDone", { n: out.length, dir, first: fileName(out[0]) }));
  });
}

// ---------- converter ----------

export async function toWord(a: App): Promise<void> {
  const { t } = a;
  if (a.scanned.length === a.doc!.info.pageCount) {
    const ok = await a.ask({
      kind: "confirm",
      title: t("feat.toWordTitle"),
      okLabel: t("feat.toWordOk"),
      message: t("feat.toWordScanMsg"),
    });
    if (ok === null) return;
  }
  const path = await window.papyrus.saveDialog(`${base(a)}.docx`, "docx");
  if (!path) return;
  await a.task(t("feat.toWordBusy"), async () => {
    const bytes = await engine.saveDocx(path);
    a.notify(t("feat.toWordDone", { path, size: size(bytes, a) }));
  });
}

export async function toText(a: App): Promise<void> {
  const { t } = a;
  const path = await window.papyrus.saveDialog(`${base(a)}.txt`, "txt");
  if (!path) return;
  await a.task(t("feat.toTextBusy"), async () => {
    const chars = await engine.saveText(path);
    a.notify(chars > 2 ? t("feat.toTextDone", { path }) : t("feat.toTextEmpty", { path }));
  });
}

// ---------- CSV spreadsheet ----------

export async function toCsv(a: App): Promise<void> {
  const { t } = a;
  const path = await window.papyrus.saveDialog(`${base(a)}.csv`, "csv");
  if (!path) return;
  await a.task(t("feat.toCsvBusy"), async () => {
    const chars = await engine.saveCsv(path);
    a.notify(chars > 2 ? t("feat.toCsvDone", { path }) : t("feat.toCsvEmpty", { path }));
  });
}

// ---------- export the comment summary ----------

export async function exportComments(a: App): Promise<void> {
  const { t } = a;
  const v = await a.askForm({
    title: t("feat.expComTitle"),
    okLabel: t("feat.expImgOk"),
    message: t("feat.expComMsg"),
    fields: [
      {
        id: "fmt",
        label: t("feat.format"),
        type: "select",
        value: "pdf",
        options: [
          { value: "pdf", label: t("feat.expComPdf") },
          { value: "md", label: t("feat.expComMd") },
          { value: "csv", label: t("feat.expComCsv") },
        ],
      },
    ],
  });
  if (!v) return;
  const fmt = v.fmt as "pdf" | "md" | "csv";
  const path = await window.papyrus.saveDialog(`${base(a)}_${t("feat.expComSuffix")}.${fmt}`, fmt);
  if (!path) return;
  await a.task(t("feat.expComBusy"), async () => {
    const bytes = await engine.saveCommentsSummary(path, fmt);
    a.notify(t("feat.expComDone", { path, size: size(bytes, a) }));
  });
}

// ---------- Tier 2: HTML/Markdown → PDF, A1 certificate, verify signatures, detect fields ----------

export async function fromHtmlOrMarkdown(a: App): Promise<void> {
  const { t } = a;
  const [f] = await window.papyrus.openDialog({ title: t("feat.htmlOpen"), webDoc: true });
  if (!f?.path) return;
  const v = await a.askForm({
    title: t("feat.htmlTitle"),
    okLabel: t("feat.htmlOk"),
    message: t("feat.htmlMsg", { name: f.name }),
    fields: [
      {
        id: "pageSize",
        label: t("feat.htmlPageSize"),
        type: "select",
        value: "A4",
        span: 3,
        options: [
          { value: "A4", label: t("feat.sizeA4") },
          { value: "Letter", label: t("feat.sizeLetter") },
        ],
      },
      { id: "landscape", label: t("feat.htmlLandscape"), type: "checkbox", value: false, span: 3 },
    ],
  });
  if (!v) return;
  const out = await a.task(t("feat.htmlBusy"), () =>
    window.papyrus.convertToPdf({ path: f.path!, pageSize: v.pageSize as "A4" | "Letter", landscape: !!v.landscape }),
  );
  if (!out) return;
  await a.openData({ path: null, name: out.name, bytes: out.bytes });
  a.notify(t("feat.htmlDone", { name: out.name }));
}
