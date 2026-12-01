import { engine, type OptimizeOptions } from "../api.ts";
import { type App, base, samePath, size } from "./shared.ts";

// ---------- optimise / compress + space audit ----------

export async function compress(a: App): Promise<void> {
  const { t } = a;
  const audit = await a.task(t("feat.auditBusy"), () => engine.auditSpace());
  const pctOf = (v: number) => (audit && audit.totalBytes > 0 ? Math.round((v / audit.totalBytes) * 100) : 0);
  const auditText = audit
    ? t("feat.auditSummary", {
        total: size(audit.totalBytes, a),
        img: size(audit.images, a),
        imgPct: pctOf(audit.images),
        imgCount: audit.imageCount,
        font: size(audit.fonts, a),
        fontPct: pctOf(audit.fonts),
        fontCount: audit.fontCount,
        streams: size(audit.streams, a),
        streamsPct: pctOf(audit.streams),
        attach: audit.attachments
          ? t("feat.auditAttach", { size: size(audit.attachments, a), count: audit.attachmentCount })
          : "",
        meta: audit.metadata ? t("feat.auditMeta", { size: size(audit.metadata, a) }) : "",
      })
    : t("feat.compressFallbackMsg");

  const v = await a.askForm({
    title: t("feat.compressTitle"),
    okLabel: t("feat.compressOk"),
    message: auditText,
    fields: [
      {
        id: "level",
        label: t("feat.compressLevel"),
        type: "select",
        value: "medium",
        options: [
          { value: "none", label: t("feat.compressNone") },
          { value: "light", label: t("feat.compressLight") },
          { value: "medium", label: t("feat.compressMed") },
          { value: "strong", label: t("feat.compressStrong") },
        ],
      },
      { id: "subsetFonts", label: t("feat.compressSubset"), type: "checkbox", value: true, span: 3 },
      { id: "deduplicate", label: t("feat.compressDedup"), type: "checkbox", value: true, span: 3 },
      { id: "stripThumbnails", label: t("feat.compressThumbs"), type: "checkbox", value: true, span: 3 },
      { id: "stripMetadata", label: t("feat.compressMeta"), type: "checkbox", value: false, span: 3 },
      { id: "stripAttachments", label: t("feat.compressAttach"), type: "checkbox", value: false, span: 3 },
      { id: "stripJavaScript", label: t("feat.compressJs"), type: "checkbox", value: false, span: 3 },
    ],
  });
  if (!v) return;
  const opts: OptimizeOptions = {
    level: v.level as OptimizeOptions["level"],
    subsetFonts: !!v.subsetFonts,
    deduplicate: !!v.deduplicate,
    stripThumbnails: !!v.stripThumbnails,
    stripMetadata: !!v.stripMetadata,
    stripAttachments: !!v.stripAttachments,
    stripJavaScript: !!v.stripJavaScript,
  };
  const r = await a.task(t("feat.compressBusy"), () => engine.exportOptimized(opts));
  if (!r) return;
  const structural = !!(opts.stripMetadata || opts.stripAttachments || opts.stripJavaScript);
  if (!structural && r.after >= r.before) {
    a.notify(t("feat.compressAlready", { size: size(r.before, a) }));
    return;
  }
  const pct = Math.round((1 - r.after / r.before) * 100);
  const path = await window.papyrus.saveDialog(`${base(a)}_${t("feat.compressSuffix")}.pdf`);
  if (!path) return;
  await a.task(t("common.saving"), async () => {
    await window.papyrus.writeFile(path, r.bytes);
    if (samePath(a.doc!.path, path)) await a.adoptFile(path, r.bytes);
    const delta = pct >= 0 ? `−${pct}%` : `+${Math.abs(pct)}%`;
    a.notify(t("feat.compressDone", { before: size(r.before, a), after: size(r.after, a), delta, path }));
  });
}

// ---------- flatten and clean metadata ----------

export async function flattenPdf(a: App): Promise<void> {
  const { t } = a;
  const ok = await a.ask({
    kind: "confirm",
    title: t("feat.flatTitle"),
    okLabel: t("feat.flatOk"),
    message: t("feat.flatMsg"),
  });
  if (ok === null) return;
  const r = await a.task(t("feat.flatBusy"), () => engine.flatten());
  if (!r) return;
  if (!r.count) {
    a.notify(t("feat.flatNone"));
    return;
  }
  await a.mutate("…", async () => r.info);
  a.notify(t("feat.flatDone", { n: r.count }));
}

export async function sanitizeMetadata(a: App): Promise<void> {
  const { t } = a;
  const ok = await a.ask({
    kind: "confirm",
    title: t("feat.sanitTitle"),
    okLabel: t("feat.sanitOk"),
    message: t("feat.sanitMsg"),
  });
  if (ok === null) return;
  const r = await a.task(t("feat.sanitBusy"), () => engine.sanitizeMetadata());
  if (!r) return;
  await a.mutate("…", async () => r.info);
  a.notify(r.removed ? t("feat.sanitDone", { n: r.removed }) : t("feat.sanitNone"));
}
