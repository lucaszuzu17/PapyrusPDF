// Priority task scheduler for the engine worker thread.
// Enforces 4 priority lanes with anti-starvation aging, cancellation by id/key/doc,
// pure-read in-flight coalescing, per-document mutation barriers, and cooperative yielding.

export type WorkerPriority = "urgent" | "interactive" | "normal" | "background";
export type TaskMode = "read" | "write";

const PRIORITY_RANK: Record<WorkerPriority, number> = {
  urgent: 0,
  interactive: 1,
  normal: 2,
  background: 3,
};

export class SchedulerCancelledError extends Error {
  readonly cancelled = true;

  constructor(reason = "Task cancelled") {
    super(reason);
    this.name = "SchedulerCancelledError";
  }
}

export function isSchedulerCancelled(err: unknown): err is SchedulerCancelledError {
  return (
    err instanceof SchedulerCancelledError ||
    (err instanceof Error && (err as { cancelled?: unknown }).cancelled === true)
  );
}

export interface TaskContext {
  readonly signal: AbortSignal;
  /** True when aborted, a higher-priority runnable task is queued, or the current time slice expired. */
  shouldYield(): boolean;
  /** Yields to the event loop and lets higher-priority runnable tasks run before resuming. */
  yieldIfNeeded(): Promise<void>;
  /** Releases the worker turn while an off-thread async step runs, then re-acquires its turn cleanly. */
  runOffload<R>(fn: () => Promise<R>): Promise<R>;
}

export interface TaskSpec<T> {
  id?: number;
  docId: number;
  priority: WorkerPriority;
  mode?: TaskMode;
  cancelKey?: string;
  dedupeKey?: string;
  run: (ctx: TaskContext) => T | Promise<T>;
}

export interface ScheduledResult<T> {
  value: T;
  shared: boolean;
  shareCount: number;
  waiterIndex: number;
}

export interface WorkerSchedulerOptions {
  /** Higher-priority dispatches allowed before promoting a runnable normal/background task. Default: 6. */
  starvationQuota?: number;
  /** Wait duration (ms) per single-lane aging promotion step. Default: 120. */
  agingIntervalMs?: number;
  /** Cooperative time slice (ms) before yielding back to the event loop. Default: 8. */
  yieldSliceMs?: number;
  now?: () => number;
  yieldTurn?: () => Promise<void>;
}

export interface SchedulerStats {
  queued: number;
  running: boolean;
  yielded: number;
  completed: number;
  cancelled: number;
  coalesced: number;
}

interface Waiter<T> {
  id: number;
  cancelKey?: string;
  cancelled: boolean;
  resolve: (res: ScheduledResult<T>) => void;
  reject: (err: unknown) => void;
}

type EntryState = "queued" | "running" | "yielding" | "yielded" | "done";

interface TaskEntry<T = unknown> {
  seq: number;
  docId: number;
  priority: number;
  mode: TaskMode;
  dedupeKey?: string;
  state: EntryState;
  waitStartMs: number;
  sliceStartMs: number;
  controller: AbortController;
  waiters: Waiter<T>[];
  run: (ctx: TaskContext) => T | Promise<T>;
  resume?: () => void;
}

const defaultYieldTurn = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

export class WorkerScheduler {
  private readonly starvationQuota: number;
  private readonly agingIntervalMs: number;
  private readonly yieldSliceMs: number;
  private readonly now: () => number;
  private readonly yieldTurn: () => Promise<void>;

  private seqCounter = 0;
  private autoIdCounter = -1;
  private consecutiveHighRuns = 0;
  private pumpScheduled = false;

  private activeRunning: TaskEntry | null = null;
  private readonly queued: TaskEntry[] = [];
  private readonly yielded: TaskEntry[] = [];
  private readonly allActive = new Set<TaskEntry>();
  private readonly waiterIndex = new Map<number, { entry: TaskEntry; waiter: Waiter<unknown> }>();

  private completedCount = 0;
  private cancelledCount = 0;
  private coalescedCount = 0;

  constructor(opts: WorkerSchedulerOptions = {}) {
    this.starvationQuota = Math.max(1, opts.starvationQuota ?? 6);
    this.agingIntervalMs = Math.max(1, opts.agingIntervalMs ?? 120);
    this.yieldSliceMs = Math.max(0, opts.yieldSliceMs ?? 8);
    this.now = opts.now ?? (() => performance.now());
    this.yieldTurn = opts.yieldTurn ?? defaultYieldTurn;
  }

  enqueue<T>(spec: TaskSpec<T>): Promise<T> {
    return this.enqueueDetailed(spec).then((res) => res.value);
  }

  enqueueDetailed<T>(spec: TaskSpec<T>): Promise<ScheduledResult<T>> {
    const mode: TaskMode = spec.mode ?? "read";
    const priority = PRIORITY_RANK[spec.priority];
    const id = spec.id ?? this.autoIdCounter--;

    if (mode === "read" && spec.dedupeKey !== undefined) {
      const existing = this.findCoalescable<T>(spec.docId, spec.dedupeKey);
      if (existing) {
        this.coalescedCount++;
        if (priority < existing.priority) existing.priority = priority;
        return new Promise<ScheduledResult<T>>((resolve, reject) => {
          const waiter: Waiter<T> = { id, cancelKey: spec.cancelKey, cancelled: false, resolve, reject };
          existing.waiters.push(waiter);
          this.waiterIndex.set(id, { entry: existing as TaskEntry, waiter: waiter as Waiter<unknown> });
          this.schedulePump();
        });
      }
    }

    if (spec.cancelKey !== undefined) {
      this.supersedeByKey(spec.cancelKey);
    }

    const now = this.now();
    return new Promise<ScheduledResult<T>>((resolve, reject) => {
      const waiter: Waiter<T> = { id, cancelKey: spec.cancelKey, cancelled: false, resolve, reject };
      const entry: TaskEntry<T> = {
        seq: ++this.seqCounter,
        docId: spec.docId,
        priority,
        mode,
        dedupeKey: spec.dedupeKey,
        state: "queued",
        waitStartMs: now,
        sliceStartMs: now,
        controller: new AbortController(),
        waiters: [waiter],
        run: spec.run,
      };
      this.queued.push(entry as TaskEntry);
      this.allActive.add(entry as TaskEntry);
      this.waiterIndex.set(id, { entry: entry as TaskEntry, waiter: waiter as Waiter<unknown> });
      this.schedulePump();
    });
  }

  cancel(id: number, reason = "Task cancelled"): boolean {
    const found = this.waiterIndex.get(id);
    if (!found) return false;
    const { entry, waiter } = found;
    this.waiterIndex.delete(id);
    if (waiter.cancelled) return false;
    waiter.cancelled = true;
    this.cancelledCount++;
    waiter.reject(new SchedulerCancelledError(reason));

    const hasLiveWaiter = entry.waiters.some((w) => !w.cancelled);
    if (!hasLiveWaiter) {
      this.abortEntry(entry, reason);
    }
    return true;
  }

  cancelByKey(cancelKey: string, reason = "Task cancelled"): number {
    return this.cancelMatchingWaiters(cancelKey, reason, false);
  }

  cancelDoc(docId: number, opts?: { readsOnly?: boolean; reason?: string }): number {
    const reason = opts?.reason ?? "Document closed";
    let count = 0;
    for (const entry of [...this.allActive]) {
      if (entry.docId !== docId) continue;
      if (opts?.readsOnly && entry.mode !== "read") continue;
      count += this.rejectEntryWaiters(entry, reason);
      this.abortEntry(entry, reason);
    }
    return count;
  }

  hasHigherPriorityRunnable(entry: TaskEntry): boolean {
    for (const candidate of this.queued) {
      if (candidate.priority < entry.priority && this.isRunnable(candidate, entry)) return true;
    }
    for (const candidate of this.yielded) {
      if (candidate !== entry && candidate.priority < entry.priority && this.isRunnable(candidate, entry)) return true;
    }
    return false;
  }

  stats(): SchedulerStats {
    return {
      queued: this.queued.length,
      running: this.activeRunning !== null,
      yielded: this.yielded.length,
      completed: this.completedCount,
      cancelled: this.cancelledCount,
      coalesced: this.coalescedCount,
    };
  }

  private findCoalescable<T>(docId: number, dedupeKey: string): TaskEntry<T> | null {
    let match: TaskEntry | null = null;
    for (const entry of this.allActive) {
      if (
        entry.docId === docId &&
        entry.mode === "read" &&
        entry.dedupeKey === dedupeKey &&
        entry.state !== "done" &&
        !entry.controller.signal.aborted
      ) {
        if (!match || entry.seq > match.seq) match = entry;
      }
    }
    if (!match) return null;
    // Do not coalesce onto a read started before a write barrier submitted for the same doc.
    for (const other of this.allActive) {
      if (other.docId === docId && other.mode === "write" && other.seq > match.seq) return null;
    }
    return match as TaskEntry<T>;
  }

  private supersedeByKey(cancelKey: string): void {
    this.cancelMatchingWaiters(cancelKey, "Superseded by newer request", true);
  }

  private cancelMatchingWaiters(cancelKey: string, reason: string, readsOnlyActive: boolean): number {
    let count = 0;
    for (const entry of [...this.allActive]) {
      const matching = entry.waiters.filter((w) => !w.cancelled && w.cancelKey === cancelKey);
      if (!matching.length) continue;
      if (readsOnlyActive && entry.state !== "queued" && entry.mode !== "read") continue;
      for (const waiter of matching) {
        waiter.cancelled = true;
        this.waiterIndex.delete(waiter.id);
        this.cancelledCount++;
        count++;
        waiter.reject(new SchedulerCancelledError(reason));
      }
      if (!entry.waiters.some((w) => !w.cancelled)) {
        this.abortEntry(entry, reason);
      }
    }
    return count;
  }

  private rejectEntryWaiters(entry: TaskEntry, reason: string): number {
    let count = 0;
    for (const waiter of entry.waiters) {
      if (waiter.cancelled) continue;
      waiter.cancelled = true;
      this.waiterIndex.delete(waiter.id);
      this.cancelledCount++;
      count++;
      waiter.reject(new SchedulerCancelledError(reason));
    }
    return count;
  }

  private abortEntry(entry: TaskEntry, _reason: string): void {
    entry.controller.abort();
    if (entry.state === "queued") {
      const idx = this.queued.indexOf(entry);
      if (idx >= 0) this.queued.splice(idx, 1);
      entry.state = "done";
      this.allActive.delete(entry);
      this.schedulePump();
    } else if (entry.state === "yielded") {
      const idx = this.yielded.indexOf(entry);
      if (idx >= 0) this.yielded.splice(idx, 1);
      const resume = entry.resume;
      entry.resume = undefined;
      if (resume) resume();
    }
  }

  private isRunnable(candidate: TaskEntry, yieldingEntry?: TaskEntry): boolean {
    for (const other of this.allActive) {
      if (other === candidate || other === yieldingEntry || other.state === "done") continue;
      if (other.docId !== candidate.docId) continue;
      if (other.seq >= candidate.seq) continue;
      if (candidate.mode === "write") return false;
      if (other.mode === "write") return false;
    }
    if (yieldingEntry && yieldingEntry !== candidate && yieldingEntry.docId === candidate.docId) {
      if (yieldingEntry.seq < candidate.seq) {
        if (candidate.mode === "write" || yieldingEntry.mode === "write") return false;
      }
    }
    return true;
  }

  private effectivePriority(entry: TaskEntry, now: number): number {
    const waited = Math.max(0, now - entry.waitStartMs);
    const boost = Math.floor(waited / this.agingIntervalMs);
    return Math.max(0, entry.priority - boost);
  }

  private pickNextRunnable(): TaskEntry | null {
    const now = this.now();
    const runnable: TaskEntry[] = [];
    for (const entry of this.queued) {
      if (this.isRunnable(entry)) runnable.push(entry);
    }
    for (const entry of this.yielded) {
      if (this.isRunnable(entry)) runnable.push(entry);
    }
    if (!runnable.length) return null;

    const lowerRunnable = runnable.filter((e) => e.priority >= PRIORITY_RANK.normal);
    if (lowerRunnable.length === 0) {
      this.consecutiveHighRuns = 0;
    } else if (this.consecutiveHighRuns >= this.starvationQuota) {
      lowerRunnable.sort((a, b) => a.waitStartMs - b.waitStartMs || a.seq - b.seq);
      this.consecutiveHighRuns = 0;
      return lowerRunnable[0];
    }

    runnable.sort((a, b) => {
      const effA = this.effectivePriority(a, now);
      const effB = this.effectivePriority(b, now);
      if (effA !== effB) return effA - effB;
      if (a.waitStartMs !== b.waitStartMs) return a.waitStartMs - b.waitStartMs;
      return a.seq - b.seq;
    });

    const chosen = runnable[0];
    if (chosen.priority < PRIORITY_RANK.normal && lowerRunnable.length > 0) {
      this.consecutiveHighRuns++;
    } else if (chosen.priority >= PRIORITY_RANK.normal) {
      this.consecutiveHighRuns = 0;
    }
    return chosen;
  }

  private schedulePump(): void {
    if (this.pumpScheduled) return;
    this.pumpScheduled = true;
    queueMicrotask(() => {
      this.pumpScheduled = false;
      this.pump();
    });
  }

  private pump(): void {
    while (this.activeRunning === null) {
      const next = this.pickNextRunnable();
      if (!next) return;

      if (next.state === "yielded") {
        const idx = this.yielded.indexOf(next);
        if (idx >= 0) this.yielded.splice(idx, 1);
        next.state = "running";
        next.sliceStartMs = this.now();
        this.activeRunning = next;
        const resume = next.resume;
        next.resume = undefined;
        resume?.();
        return;
      }

      const idx = this.queued.indexOf(next);
      if (idx >= 0) this.queued.splice(idx, 1);
      if (next.controller.signal.aborted) {
        next.state = "done";
        this.allActive.delete(next);
        continue;
      }

      this.startEntry(next);
      return;
    }
  }

  private startEntry(entry: TaskEntry): void {
    entry.state = "running";
    entry.sliceStartMs = this.now();
    this.activeRunning = entry;

    const ctx: TaskContext = {
      signal: entry.controller.signal,
      shouldYield: () => {
        if (entry.controller.signal.aborted) return true;
        if (this.hasHigherPriorityRunnable(entry)) return true;
        return this.now() - entry.sliceStartMs >= this.yieldSliceMs;
      },
      yieldIfNeeded: async () => {
        if (entry.controller.signal.aborted) throw new SchedulerCancelledError();
        const needYield = this.hasHigherPriorityRunnable(entry) || this.now() - entry.sliceStartMs >= this.yieldSliceMs;
        if (!needYield) return;
        await this.suspendAndReacquire(entry, this.yieldTurn);
      },
      runOffload: async <R>(fn: () => Promise<R>): Promise<R> => {
        if (entry.controller.signal.aborted) throw new SchedulerCancelledError();
        return this.suspendAndReacquire(entry, fn);
      },
    };

    Promise.resolve()
      .then(() => entry.run(ctx))
      .then(
        (value) => this.finishEntry(entry, true, value),
        (err) => this.finishEntry(entry, false, err),
      );
  }

  private async suspendAndReacquire<R>(entry: TaskEntry, work: () => Promise<R>): Promise<R> {
    if (this.activeRunning === entry) this.activeRunning = null;
    entry.state = "yielding";
    this.schedulePump();

    let result: R;
    try {
      result = await work();
    } catch (err) {
      if (entry.controller.signal.aborted) throw new SchedulerCancelledError();
      throw err;
    }

    if (entry.controller.signal.aborted) throw new SchedulerCancelledError();

    await new Promise<void>((resolve) => {
      entry.state = "yielded";
      entry.waitStartMs = this.now();
      entry.resume = resolve;
      this.yielded.push(entry);
      this.schedulePump();
    });

    if (entry.controller.signal.aborted) throw new SchedulerCancelledError();
    return result;
  }

  private finishEntry(entry: TaskEntry, ok: boolean, payload: unknown): void {
    if (this.activeRunning === entry) this.activeRunning = null;
    const yIdx = this.yielded.indexOf(entry);
    if (yIdx >= 0) this.yielded.splice(yIdx, 1);
    entry.state = "done";
    this.allActive.delete(entry);

    const liveWaiters = entry.waiters.filter((w) => !w.cancelled);
    for (const waiter of entry.waiters) this.waiterIndex.delete(waiter.id);

    if (ok && !entry.controller.signal.aborted) {
      this.completedCount++;
      const shareCount = liveWaiters.length;
      const shared = shareCount > 1;
      for (let i = 0; i < shareCount; i++) {
        liveWaiters[i].resolve({ value: payload, shared, shareCount, waiterIndex: i });
      }
    } else {
      const err =
        entry.controller.signal.aborted && !isSchedulerCancelled(payload) ? new SchedulerCancelledError() : payload;
      for (const waiter of liveWaiters) {
        if (isSchedulerCancelled(err)) this.cancelledCount++;
        waiter.reject(err);
      }
    }

    this.schedulePump();
  }
}
