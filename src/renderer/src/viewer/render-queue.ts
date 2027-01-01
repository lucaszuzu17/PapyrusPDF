// Bounded renderer-side render queue with priority, pre-IPC cancellation for scrolled-out pages,
// stale-response token validation, and zero-copy RGBA -> ImageData conversion.

export interface RenderToken {
  readonly docId: number;
  readonly rev: number;
  readonly gen: number;
  readonly page: number;
  readonly scaleKey: string;
}

export function formatScaleKey(zoom: number, dpr: number): string {
  return `${Math.round(zoom * 10_000)}@${Math.round(dpr * 1_000)}`;
}

export function tokensEqual(a: RenderToken | null, b: RenderToken | null): boolean {
  if (!a || !b) return false;
  return a.docId === b.docId && a.rev === b.rev && a.gen === b.gen && a.page === b.page && a.scaleKey === b.scaleKey;
}

/**
 * Wraps RGBA bytes in an ImageData without copying when backed by a standard ArrayBuffer.
 * Falls back to a copy only when backed by a SharedArrayBuffer.
 */
export function rgbaToImageData(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): ImageData {
  const clamped =
    rgba.buffer instanceof ArrayBuffer
      ? rgba instanceof Uint8ClampedArray
        ? (rgba as Uint8ClampedArray<ArrayBuffer>)
        : new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength)
      : new Uint8ClampedArray(rgba);
  return new ImageData(clamped, width, height);
}

export interface RenderRequest<T> {
  /** Logical slot key (e.g. "page:1:42" or "thumb:1:42"); a newer request replaces any queued one for the same key. */
  readonly key: string;
  /** Lower number runs first (0 = active viewer page, 1 = sidebar/organizer thumbnail). */
  readonly priority: number;
  readonly token: RenderToken;
  readonly run: () => Promise<T>;
}

export interface RenderHandle<T> {
  readonly promise: Promise<{ status: "ok"; value: T; token: RenderToken } | { status: "cancelled" }>;
  cancel: () => void;
}

interface QueueEntry<T> {
  readonly id: number;
  readonly key: string;
  readonly priority: number;
  readonly token: RenderToken;
  readonly run: () => Promise<T>;
  cancelled: boolean;
  started: boolean;
  resolve: (res: { status: "ok"; value: T; token: RenderToken } | { status: "cancelled" }) => void;
  reject: (err: unknown) => void;
}

/**
 * Limits concurrent `engine.render` calls so rapid scrolling drops superseded/offscreen pages
 * before they ever reach Electron IPC or the single MuPDF worker thread.
 */
export class RenderQueue {
  readonly maxConcurrent: number;
  private active = 0;
  private seq = 0;
  private readonly pending: QueueEntry<unknown>[] = [];

  constructor(maxConcurrent = 3) {
    this.maxConcurrent = Math.max(1, maxConcurrent);
  }

  get inFlightCount(): number {
    return this.active;
  }

  get queuedCount(): number {
    return this.pending.length;
  }

  enqueue<T>(req: RenderRequest<T>): RenderHandle<T> {
    // Drop any unstarted older request for the same logical slot.
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.pending[i].key === req.key) {
        const prev = this.pending.splice(i, 1)[0];
        prev.cancelled = true;
        prev.resolve({ status: "cancelled" });
      }
    }

    let entry!: QueueEntry<T>;
    const promise = new Promise<{ status: "ok"; value: T; token: RenderToken } | { status: "cancelled" }>(
      (resolve, reject) => {
        entry = {
          id: ++this.seq,
          key: req.key,
          priority: req.priority,
          token: req.token,
          run: req.run,
          cancelled: false,
          started: false,
          resolve,
          reject,
        };
      },
    );

    // Insert keeping lower priority values first; within the same priority, newest-last (FIFO).
    let insertAt = this.pending.length;
    for (let i = 0; i < this.pending.length; i++) {
      if (this.pending[i].priority > entry.priority) {
        insertAt = i;
        break;
      }
    }
    this.pending.splice(insertAt, 0, entry as QueueEntry<unknown>);
    this.drain();

    return {
      promise,
      cancel: () => {
        if (entry.cancelled) return;
        entry.cancelled = true;
        if (!entry.started) {
          const idx = this.pending.indexOf(entry as QueueEntry<unknown>);
          if (idx >= 0) this.pending.splice(idx, 1);
          entry.resolve({ status: "cancelled" });
        }
      },
    };
  }

  /** Cancels every queued (unstarted) job whose token does not match `docId` + `gen`. */
  cancelAllExcept(docId: number, gen: number): void {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const e = this.pending[i];
      if (e.token.docId !== docId || e.token.gen !== gen) {
        this.pending.splice(i, 1);
        e.cancelled = true;
        e.resolve({ status: "cancelled" });
      }
    }
  }

  private drain(): void {
    while (this.active < this.maxConcurrent && this.pending.length > 0) {
      const next = this.pending.shift()!;
      if (next.cancelled) continue;
      next.started = true;
      this.active++;
      void this.runEntry(next);
    }
  }

  private async runEntry(entry: QueueEntry<unknown>): Promise<void> {
    try {
      const value = await entry.run();
      this.active--;
      this.drain();
      if (entry.cancelled) entry.resolve({ status: "cancelled" });
      else entry.resolve({ status: "ok", value, token: entry.token });
    } catch (err) {
      this.active--;
      this.drain();
      if (entry.cancelled) entry.resolve({ status: "cancelled" });
      else entry.reject(err);
    }
  }
}

/** Shared renderer-side queue: viewer pages (priority 0) always preempt thumbnails (priority 1). */
export const viewerRenderQueue = new RenderQueue(3);
