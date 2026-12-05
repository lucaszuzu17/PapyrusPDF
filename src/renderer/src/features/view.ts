import type { I18nKey } from "../../../shared/i18n.ts";
import { engine } from "../api.ts";
import type { ReadMode } from "../state.tsx";
import type { App } from "./shared.ts";

// ---------- compare two PDFs ----------

export async function comparePdf(a: App): Promise<void> {
  const { t } = a;
  const [f] = await window.papyrus.openDialog({ title: t("feat.compareOpen") });
  if (!f) return;
  const report = await a.task(t("feat.compareBusy", { name: f.name }), () => engine.comparePdf(f.bytes, f.name));
  if (report) a.setCompareReport(report);
}

// ---------- reading mode ----------

const MODES: ReadMode[] = ["normal", "sepia", "dark"];

const MODE_KEY: Record<ReadMode, I18nKey> = {
  normal: "feat.readNormal",
  sepia: "feat.readSepia",
  dark: "feat.readDark",
};

export function cycleReadMode(a: App): void {
  const next = MODES[(MODES.indexOf(a.readMode) + 1) % MODES.length];
  a.setReadMode(next);
  a.notify(a.t("feat.readNotify", { mode: a.t(MODE_KEY[next]) }));
}
