// Restoring the crash-recovery drafts offered at start-up.
// Pure functions with no Electron or React import, so they are tested directly under Node.

/** What restoring a draft does, one step at a time. */
export interface RestoreSteps<D> {
  load: (id: string) => Promise<D | null>;
  /** Opens the draft in a new tab, as a document with unsaved changes; null when the person gives up. */
  open: (draft: D) => Promise<number | null | undefined>;
  /**
   * Atomically transfers the draft on disk from `oldId` to the new session's draft for `tab` (zero IPC byte bounce,
   * zero duplicate/missing crash window). When provided, replaces `saveAgain` + `remove`.
   */
  adopt?: (oldId: string, tab: number, draft: D) => Promise<unknown>;
  /** Saves a draft of the tab that has just been opened, under this session's name. */
  saveAgain?: (tab: number, draft: D) => Promise<unknown>;
  remove?: (id: string) => Promise<unknown>;
}

/** How many drafts were opened, and the ones that were not: those stay on disk and are still offered. */
export interface RestoreReport<T> {
  restored: number;
  kept: T[];
}

/**
 * Restores the drafts one by one. A draft is removed or replaced only after its document is open and persisted
 * under this session, so there is a copy on disk all the time and duplicate ids in `items` are skipped.
 */
export async function restoreDrafts<T extends { id: string }, D>(
  items: readonly T[],
  steps: RestoreSteps<D>,
): Promise<RestoreReport<T>> {
  const report: RestoreReport<T> = { restored: 0, kept: [] };
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const draft = await steps.load(item.id).catch(() => null);
    const tab = draft === null ? null : await steps.open(draft).catch(() => null);
    if (draft === null || tab === null || tab === undefined) {
      report.kept.push(item);
      continue;
    }
    report.restored++;
    try {
      if (steps.adopt) {
        await steps.adopt(item.id, tab, draft);
      } else {
        await steps.saveAgain?.(tab, draft);
        await steps.remove?.(item.id);
      }
    } catch (e) {
      // the old draft stays on disk and is offered at the next start
      console.warn(`[recovery] ${item.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return report;
}
