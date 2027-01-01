// Byte-bounded LRU cache for rendered page RGBA bitmaps and safe Transferable helper.
// Keyed on the full render-invalidating state tuple so edits, rotations, undo/redo,
// layer visibility toggles, and tab reloads never serve stale pixels.

export const DEFAULT_RENDER_CACHE_BYTES = 64 * 1024 * 1024;

export interface RenderCacheKey {
  docId: number;
  docGen: number;
  contentRev: number;
  layerRev: number;
  page: number;
  scale: number;
}

export interface RenderedBitmap {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

export interface RenderCacheStats {
  entries: number;
  bytes: number;
  maxBytes: number;
  hits: number;
  misses: number;
  evictions: number;
}

interface CacheEntry extends RenderedBitmap {
  docId: number;
  bytes: number;
}

/** Quantizes scale to 4 decimal places to avoid float-jitter cache misses without changing output dimensions. */
export function scaleKey(scale: number): number {
  return Math.round(scale * 10_000);
}

export function makeRenderCacheKey(key: RenderCacheKey): string {
  return `${key.docId}:${key.docGen}:${key.contentRev}:${key.layerRev}:${key.page}:${scaleKey(key.scale)}`;
}

/**
 * Prepares an RGBA pixel buffer for `postMessage(..., transfer)`.
 * Only transfers the existing backing `ArrayBuffer` when ownership is strictly exclusive
 * (not cached and not shared across coalesced waiters) and the view covers the full buffer.
 * Shared or cached buffers are cloned into a fresh standalone buffer so they are never detached.
 */
export function cloneForTransfer(
  rgba: Uint8ClampedArray,
  exclusive: boolean,
): { rgba: Uint8ClampedArray; transfer: ArrayBuffer[] } {
  const canZeroCopy =
    exclusive &&
    rgba.buffer instanceof ArrayBuffer &&
    rgba.byteOffset === 0 &&
    rgba.byteLength === rgba.buffer.byteLength;
  if (canZeroCopy) {
    return { rgba, transfer: [rgba.buffer] };
  }
  const copy = new Uint8ClampedArray(rgba);
  return { rgba: copy, transfer: [copy.buffer] };
}

export class RenderCache {
  private readonly maxBytes: number;
  private readonly entries = new Map<string, CacheEntry>();
  private totalBytes = 0;
  private hitCount = 0;
  private missCount = 0;
  private evictionCount = 0;

  constructor(maxBytes = DEFAULT_RENDER_CACHE_BYTES) {
    this.maxBytes = Math.max(0, Math.floor(maxBytes));
  }

  get(key: RenderCacheKey): RenderedBitmap | null {
    const id = makeRenderCacheKey(key);
    const entry = this.entries.get(id);
    if (!entry) {
      this.missCount++;
      return null;
    }
    this.hitCount++;
    // Refresh recency to MRU tail.
    this.entries.delete(id);
    this.entries.set(id, entry);
    return { width: entry.width, height: entry.height, rgba: entry.rgba };
  }

  /** Stores a bitmap if it fits within `maxBytes`, evicting LRU entries as needed. Returns true when stored. */
  set(key: RenderCacheKey, value: RenderedBitmap): boolean {
    const bytes = value.rgba.byteLength;
    if (bytes <= 0 || bytes > this.maxBytes) return false;

    const id = makeRenderCacheKey(key);
    const existing = this.entries.get(id);
    if (existing) {
      this.totalBytes -= existing.bytes;
      this.entries.delete(id);
    }

    while (this.totalBytes + bytes > this.maxBytes && this.entries.size > 0) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.entries.get(oldestKey)!;
      this.entries.delete(oldestKey);
      this.totalBytes -= oldest.bytes;
      this.evictionCount++;
    }

    if (this.totalBytes + bytes > this.maxBytes) return false;

    this.entries.set(id, {
      docId: key.docId,
      width: value.width,
      height: value.height,
      rgba: value.rgba,
      bytes,
    });
    this.totalBytes += bytes;
    return true;
  }

  invalidateDoc(docId: number): number {
    let removed = 0;
    for (const [id, entry] of this.entries) {
      if (entry.docId !== docId) continue;
      this.entries.delete(id);
      this.totalBytes -= entry.bytes;
      removed++;
    }
    return removed;
  }

  clear(): void {
    this.entries.clear();
    this.totalBytes = 0;
  }

  stats(): RenderCacheStats {
    return {
      entries: this.entries.size,
      bytes: this.totalBytes,
      maxBytes: this.maxBytes,
      hits: this.hitCount,
      misses: this.missCount,
      evictions: this.evictionCount,
    };
  }
}
