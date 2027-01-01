// Crash-recovery auto-save for every open tab with unsaved changes, not only the front one (R8, FR6.8).
// Pure functions with no Electron or React import, so they are tested directly under Node.

/** What auto-save needs to know about a tab. */
export interface AutosaveTab {
  id: number;
  dirty: boolean;
  /** Open-document generation and content revision, used to skip redundant writes for an unchanged revision. */
  gen?: number;
  rev?: number;
}

/** The tabs that need a recovery draft now: every tab with unsaved changes, the front tab first. */
export function tabsToAutosave<T extends AutosaveTab>(tabs: readonly T[], frontTabId: number | null): T[] {
  const dirty = tabs.filter((t) => t.dirty);
  const front = dirty.filter((t) => t.id === frontTabId);
  return [...front, ...dirty.filter((t) => t.id !== frontTabId)];
}

/** Outcome of one auto-save tick (legacy helper shape). */
export interface AutosaveReport {
  saved: number[];
  failed: { id: number; error: string }[];
}

/** Structured outcome returned by a per-tab save callback in `AutosaveController.runCycle`. */
export type AutosaveStepResult =
  | undefined
  | { status: "saved" }
  | { status: "unchanged" }
  | { status: "too-large"; bytes?: number; limit?: number }
  | { status: "skipped" };

/** Structured outcome of one guarded auto-save cycle with revision deduplication and overlap protection. */
export interface AutosaveCycleReport {
  saved: number[];
  unchanged: number[];
  skippedTooLarge: { id: number; bytes?: number; limit?: number }[];
  failed: { id: number; error: string }[];
  overlapped: boolean;
}

export type AutosaveNoticeKind = "too-large" | "failed";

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

type TrackedOutcome = { key: string; status: "saved" | "too-large" };

const revisionKeyOf = (t: AutosaveTab): string | null =>
  t.gen !== undefined && t.rev !== undefined ? `${t.gen}:${t.rev}` : null;

/**
 * Stateful pure controller for periodic auto-save ticks:
 * - Prevents overlapping cycles when a slow write exceeds the interval (re-entrancy guard).
 * - Deduplicates unchanged dirty revisions (`(gen, rev)`) for both saved and over-limit tabs while retrying failures.
 * - Throttles user-facing notices per tab and issue kind so recovery-unavailable warnings are clear without spamming.
 */
export function createAutosaveController() {
  let inFlight = false;
  const lastOutcome = new Map<number, TrackedOutcome>();
  const notifiedIssue = new Map<number, AutosaveNoticeKind>();

  const clearTab = (tabId: number): void => {
    lastOutcome.delete(tabId);
    notifiedIssue.delete(tabId);
  };

  /** True once per `(tabId, kind)` episode; resets when the tab saves cleanly, switches issue kind, or closes. */
  const shouldNotify = (tabId: number, kind: AutosaveNoticeKind): boolean => {
    if (notifiedIssue.get(tabId) === kind) return false;
    notifiedIssue.set(tabId, kind);
    return true;
  };

  const runCycle = async <T extends AutosaveTab>(
    tabs: readonly T[],
    frontTabId: number | null,
    saveOne: (tab: T) => Promise<AutosaveStepResult>,
  ): Promise<AutosaveCycleReport> => {
    if (inFlight) {
      return { saved: [], unchanged: [], skippedTooLarge: [], failed: [], overlapped: true };
    }
    inFlight = true;
    try {
      const dirtyIds = new Set(tabs.filter((t) => t.dirty).map((t) => t.id));
      // Prune tabs that were saved or closed so future edits or undo-after-save are saved again.
      for (const id of [...lastOutcome.keys()]) {
        if (!dirtyIds.has(id)) clearTab(id);
      }
      for (const id of [...notifiedIssue.keys()]) {
        if (!dirtyIds.has(id)) notifiedIssue.delete(id);
      }

      const pending = tabsToAutosave(tabs, frontTabId);
      const report: AutosaveCycleReport = {
        saved: [],
        unchanged: [],
        skippedTooLarge: [],
        failed: [],
        overlapped: false,
      };

      for (const t of pending) {
        const key = revisionKeyOf(t);
        const prev = lastOutcome.get(t.id);
        if (key !== null && prev && prev.key === key) {
          report.unchanged.push(t.id);
          continue;
        }
        try {
          const outcome = await saveOne(t);
          if (!outcome || outcome.status === "saved") {
            if (key !== null) lastOutcome.set(t.id, { key, status: "saved" });
            notifiedIssue.delete(t.id);
            report.saved.push(t.id);
          } else if (outcome.status === "unchanged") {
            if (key !== null) lastOutcome.set(t.id, { key, status: "saved" });
            report.unchanged.push(t.id);
          } else if (outcome.status === "too-large") {
            if (key !== null) lastOutcome.set(t.id, { key, status: "too-large" });
            report.skippedTooLarge.push({ id: t.id, bytes: outcome.bytes, limit: outcome.limit });
          }
        } catch (e) {
          report.failed.push({ id: t.id, error: e instanceof Error ? e.message : String(e) });
        }
      }
      return report;
    } finally {
      inFlight = false;
    }
  };

  return {
    runCycle,
    clearTab,
    shouldNotify,
    isRunning: () => inFlight,
  };
}
