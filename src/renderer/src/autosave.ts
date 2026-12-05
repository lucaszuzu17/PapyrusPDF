// Crash-recovery auto-save for every open tab with unsaved changes, not only the front one (R8, FR6.8).
// Pure functions with no Electron or React import, so they are tested directly under Node.

/** What auto-save needs to know about a tab. */
export interface AutosaveTab {
  id: number;
  dirty: boolean;
}

/** The tabs that need a recovery draft now: every tab with unsaved changes, the front tab first. */
export function tabsToAutosave<T extends AutosaveTab>(tabs: readonly T[], frontTabId: number | null): T[] {
  const dirty = tabs.filter((t) => t.dirty);
  const front = dirty.filter((t) => t.id === frontTabId);
  return [...front, ...dirty.filter((t) => t.id !== frontTabId)];
}

/** Outcome of one auto-save tick. */
export interface AutosaveReport {
  saved: number[];
  failed: { id: number; error: string }[];
}

/**
 * Saves the given tabs one at a time (each read goes through that tab's own engine session).
 * A tab whose save fails is reported and does not stop the others.
 */
export async function autosaveTabs<T extends AutosaveTab>(
  tabs: readonly T[],
  saveOne: (tab: T) => Promise<void>,
): Promise<AutosaveReport> {
  const report: AutosaveReport = { saved: [], failed: [] };
  for (const t of tabs) {
    try {
      await saveOne(t);
      report.saved.push(t.id);
    } catch (e) {
      report.failed.push({ id: t.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return report;
}
