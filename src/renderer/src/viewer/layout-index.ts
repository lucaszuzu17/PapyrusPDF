// Pure layout position index, binary-search visibility/current-page queries,
// row-anchored zoom maths, and virtualization window planning for the reader and thumbnail rail.

export const VIEWER_PAD_TOP = 16;
export const VIEWER_PAD_BOTTOM = 40;
export const VIEWER_PAD_X = 32;
export const VIEWER_GAP = 16;

/**
 * Documents up to this many pages mount every row so small-document layout and E2E
 * assertions see the full page list while still using O(log N) scroll, jump and zoom maths.
 */
export const VIRTUALIZE_THRESHOLD = 24;
/** Pages within this vertical margin around the viewport are actively rendered. */
export const VISIBLE_OVERSCAN_PX = 800;
/** Rows within this vertical margin stay mounted in the DOM to avoid churn on small scroll jitter. */
export const MOUNT_OVERSCAN_PX = 1200;

export const THUMB_WIDTH = 120;
export const THUMB_CHROME_HEIGHT = 37;
export const THUMB_GAP = 10;
export const THUMB_OVERSCAN_PX = 400;
export const THUMB_VIRTUALIZE_THRESHOLD = 24;

export type ViewerLayout = "single" | "double";

export interface PageDimensions {
  readonly width: number;
  readonly height: number;
}

export interface LayoutIndex {
  readonly pageCount: number;
  readonly rowCount: number;
  readonly layout: ViewerLayout;
  readonly zoom: number;
  readonly rowTop: Float64Array;
  readonly rowHeight: Float64Array;
  readonly rowFirstPage: Int32Array;
  readonly totalHeight: number;
  readonly maxRowWidth: number;
}

export interface ZoomAnchor {
  readonly row: number;
  /** Fraction of the anchored row height [0..1]. */
  readonly rowFrac: number;
  /** Constant unscaled CSS pixel offset when anchored in padding or an inter-row gap. */
  readonly gapOffset: number;
  /** Vertical offset inside the viewport from scrollTop to the anchor point. */
  readonly viewportY: number;
}

export interface VirtualPlan {
  readonly virtualized: boolean;
  readonly startRow: number;
  readonly endRow: number;
  readonly paddingTop: number;
  readonly paddingBottom: number;
  /** Pinned rows outside [startRow, endRow] that must remain mounted at their exact top offset. */
  readonly pinnedOutside: number[];
}

export interface ThumbLayoutIndex {
  readonly pageCount: number;
  readonly width: number;
  readonly itemTop: Float64Array;
  readonly itemHeight: Float64Array;
  readonly totalHeight: number;
}

const safeDim = (v: number) => (Number.isFinite(v) && v > 0 ? v : 1);

/** Builds the prefix-sum row layout for single-page or side-by-side double-page mode. */
export function buildLayoutIndex(pages: readonly PageDimensions[], zoom: number, layout: ViewerLayout): LayoutIndex {
  const pageCount = pages.length;
  const z = safeDim(zoom);
  const rowCount = layout === "double" ? Math.ceil(pageCount / 2) : pageCount;
  const rowTop = new Float64Array(rowCount);
  const rowHeight = new Float64Array(rowCount);
  const rowFirstPage = new Int32Array(rowCount);
  let y = VIEWER_PAD_TOP;
  let maxRowWidth = 0;
  for (let r = 0; r < rowCount; r++) {
    const p0 = layout === "double" ? r * 2 : r;
    const a = pages[p0];
    let h = safeDim(a.height) * z;
    let w = safeDim(a.width) * z;
    if (layout === "double" && p0 + 1 < pageCount) {
      const b = pages[p0 + 1];
      const bh = safeDim(b.height) * z;
      if (bh > h) h = bh;
      w += VIEWER_GAP + safeDim(b.width) * z;
    }
    rowTop[r] = y;
    rowHeight[r] = h;
    rowFirstPage[r] = p0;
    if (w > maxRowWidth) maxRowWidth = w;
    y += h + VIEWER_GAP;
  }
  const totalHeight = rowCount > 0 ? y - VIEWER_GAP + VIEWER_PAD_BOTTOM : VIEWER_PAD_TOP + VIEWER_PAD_BOTTOM;
  return { pageCount, rowCount, layout, zoom: z, rowTop, rowHeight, rowFirstPage, totalHeight, maxRowWidth };
}

/** Row index containing `page` (clamped to valid rows when `rowCount` is given). */
export function rowIndexForPage(layout: ViewerLayout, page: number, rowCount?: number): number {
  const clampedPage = Math.max(0, Math.floor(page));
  const row = layout === "double" ? Math.floor(clampedPage / 2) : clampedPage;
  if (rowCount === undefined) return row;
  if (rowCount <= 0) return 0;
  return Math.min(rowCount - 1, row);
}

/** Exact CSS top coordinate of `page` inside `.pages` (matches `pageEl.offsetTop`). */
export function pageTop(index: LayoutIndex, page: number): number {
  if (index.rowCount === 0) return VIEWER_PAD_TOP;
  return index.rowTop[rowIndexForPage(index.layout, page, index.rowCount)];
}

/** Target `scrollTop` for navigating to `page` (matches `el.offsetTop - 16`). */
export function scrollTopForPage(index: LayoutIndex, page: number): number {
  return Math.max(0, pageTop(index, page) - VIEWER_PAD_TOP);
}

/** Binary search for the largest row `r` whose `rowTop[r] <= y` (0 when empty or above row 0). */
export function rowAtY(index: LayoutIndex, y: number): number {
  const { rowCount, rowTop } = index;
  if (rowCount === 0) return 0;
  let lo = 0;
  let hi = rowCount - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (rowTop[mid] <= y) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * Current page for a given scroll position: the page owning the row at 30% down the viewport
 * (in two-page mode, the left page of that spread).
 */
export function currentPageAtScroll(index: LayoutIndex, scrollTop: number, clientHeight: number): number {
  if (index.rowCount === 0) return 0;
  const mid = scrollTop + Math.max(0, clientHeight) * 0.3;
  return index.rowFirstPage[rowAtY(index, mid)];
}

/** Inclusive `[startRow, endRow]` overlapping `[minY, maxY]`, or `[0, -1]` when empty. */
export function rowRangeForBand(index: LayoutIndex, minY: number, maxY: number): [number, number] {
  const { rowCount, rowTop, rowHeight } = index;
  if (rowCount === 0) return [0, -1];
  let lo = 0;
  let hi = rowCount - 1;
  let start = rowCount - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (rowTop[mid] + rowHeight[mid] >= minY) {
      start = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  const end = rowAtY(index, maxY);
  return [start, Math.max(start, end)];
}

/** Inclusive `[startRow, endRow]` visible within `overscanPx` of the viewport. */
export function visibleRowRange(
  index: LayoutIndex,
  scrollTop: number,
  clientHeight: number,
  overscanPx = VISIBLE_OVERSCAN_PX,
): [number, number] {
  if (index.rowCount === 0) return [0, -1];
  const minY = Math.max(0, scrollTop - overscanPx);
  const maxY = Math.max(0, scrollTop) + Math.max(1, clientHeight) + overscanPx;
  return rowRangeForBand(index, minY, maxY);
}

/** Whether `page` belongs to a row inside `[startRow, endRow]`. */
export function isPageInRowRange(layout: ViewerLayout, page: number, startRow: number, endRow: number): boolean {
  if (endRow < startRow) return false;
  const r = rowIndexForPage(layout, page);
  return r >= startRow && r <= endRow;
}

/** Captures the exact row-relative anchor at `anchorViewportY` before a zoom change. */
export function captureZoomAnchor(
  index: LayoutIndex,
  scrollTop: number,
  clientHeight: number,
  anchorViewportY = clientHeight / 2,
): ZoomAnchor {
  if (index.rowCount === 0) return { row: 0, rowFrac: 0, gapOffset: 0, viewportY: anchorViewportY };
  const docY = scrollTop + anchorViewportY;
  const row = rowAtY(index, docY);
  const top = index.rowTop[row];
  const h = index.rowHeight[row];
  const rel = docY - top;
  if (rel < 0) return { row, rowFrac: 0, gapOffset: rel, viewportY: anchorViewportY };
  if (rel > h) return { row, rowFrac: 1, gapOffset: rel - h, viewportY: anchorViewportY };
  return { row, rowFrac: h > 0 ? rel / h : 0, gapOffset: 0, viewportY: anchorViewportY };
}

/** Restores `scrollTop` for `anchor` on the post-zoom layout index with zero gap drift. */
export function scrollTopForZoomAnchor(nextIndex: LayoutIndex, anchor: ZoomAnchor): number {
  if (nextIndex.rowCount === 0) return 0;
  const row = Math.min(nextIndex.rowCount - 1, Math.max(0, anchor.row));
  const docY = nextIndex.rowTop[row] + anchor.rowFrac * nextIndex.rowHeight[row] + anchor.gapOffset;
  return Math.max(0, docY - anchor.viewportY);
}

/** Keeps the horizontal anchor centered relative to `.pages` content width across zoom changes. */
export function scrollLeftForZoomAnchor(
  prevIndex: LayoutIndex,
  nextIndex: LayoutIndex,
  scrollLeft: number,
  clientWidth: number,
  anchorViewportX = clientWidth / 2,
): number {
  const prevContentW = Math.max(clientWidth, prevIndex.maxRowWidth + VIEWER_PAD_X * 2);
  const nextContentW = Math.max(clientWidth, nextIndex.maxRowWidth + VIEWER_PAD_X * 2);
  const ratio = prevIndex.zoom > 0 ? nextIndex.zoom / prevIndex.zoom : 1;
  const offsetFromCenter = scrollLeft + anchorViewportX - prevContentW / 2;
  const nextDocX = nextContentW / 2 + offsetFromCenter * ratio;
  return Math.max(0, Math.min(Math.max(0, nextContentW - clientWidth), nextDocX - anchorViewportX));
}

/** Computes which rows to mount in flow, spacer paddings, and any pinned rows outside the window. */
export function computeVirtualPlan(
  index: LayoutIndex,
  scrollTop: number,
  clientHeight: number,
  pinnedPages: ReadonlySet<number>,
  opts?: { overscanPx?: number; threshold?: number },
): VirtualPlan {
  const threshold = opts?.threshold ?? VIRTUALIZE_THRESHOLD;
  const overscanPx = opts?.overscanPx ?? MOUNT_OVERSCAN_PX;
  if (index.rowCount === 0) {
    return {
      virtualized: false,
      startRow: 0,
      endRow: -1,
      paddingTop: VIEWER_PAD_TOP,
      paddingBottom: VIEWER_PAD_BOTTOM,
      pinnedOutside: [],
    };
  }
  if (index.pageCount <= threshold) {
    return {
      virtualized: false,
      startRow: 0,
      endRow: index.rowCount - 1,
      paddingTop: VIEWER_PAD_TOP,
      paddingBottom: VIEWER_PAD_BOTTOM,
      pinnedOutside: [],
    };
  }
  const [startRow, endRow] = visibleRowRange(index, scrollTop, clientHeight, overscanPx);
  const paddingTop = index.rowTop[startRow];
  const lastBottom = index.rowTop[endRow] + index.rowHeight[endRow];
  const paddingBottom = Math.max(VIEWER_PAD_BOTTOM, index.totalHeight - lastBottom);
  const outsideSet = new Set<number>();
  for (const p of pinnedPages) {
    if (p < 0 || p >= index.pageCount) continue;
    const r = rowIndexForPage(index.layout, p, index.rowCount);
    if (r < startRow || r > endRow) outsideSet.add(r);
  }
  const pinnedOutside = [...outsideSet].sort((a, b) => a - b);
  return { virtualized: true, startRow, endRow, paddingTop, paddingBottom, pinnedOutside };
}

/** Builds a vertical prefix-sum layout for sidebar thumbnail buttons. */
export function buildThumbLayoutIndex(
  pages: readonly PageDimensions[],
  width = THUMB_WIDTH,
  chromeHeight = THUMB_CHROME_HEIGHT,
  gap = THUMB_GAP,
): ThumbLayoutIndex {
  const pageCount = pages.length;
  const itemTop = new Float64Array(pageCount);
  const itemHeight = new Float64Array(pageCount);
  let y = 0;
  for (let i = 0; i < pageCount; i++) {
    const p = pages[i];
    const scale = width / safeDim(p.width);
    const h = safeDim(p.height) * scale + chromeHeight;
    itemTop[i] = y;
    itemHeight[i] = h;
    y += h + gap;
  }
  const totalHeight = pageCount > 0 ? y - gap : 0;
  return { pageCount, width, itemTop, itemHeight, totalHeight };
}

/** Inclusive `[start, end]` thumbnail indices overlapping `[scrollTop - overscanPx, scrollTop + clientHeight + overscanPx]`. */
export function visibleThumbRange(
  index: ThumbLayoutIndex,
  scrollTop: number,
  clientHeight: number,
  overscanPx = THUMB_OVERSCAN_PX,
): [number, number] {
  const { pageCount, itemTop, itemHeight } = index;
  if (pageCount === 0) return [0, -1];
  const minY = Math.max(0, scrollTop - overscanPx);
  const maxY = Math.max(0, scrollTop) + Math.max(1, clientHeight) + overscanPx;
  let lo = 0;
  let hi = pageCount - 1;
  let start = pageCount - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (itemTop[mid] + itemHeight[mid] >= minY) {
      start = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  lo = 0;
  hi = pageCount - 1;
  let end = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (itemTop[mid] <= maxY) {
      end = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return [start, Math.max(start, end)];
}

export interface RenderRowItem {
  readonly row: number;
  readonly outside: boolean;
}

/** Ordered list of rows to render (pinned-before, in-window flow rows, pinned-after). */
export function rowsForVirtualPlan(plan: VirtualPlan): RenderRowItem[] {
  const out: RenderRowItem[] = [];
  for (const r of plan.pinnedOutside) if (r < plan.startRow) out.push({ row: r, outside: true });
  for (let r = plan.startRow; r <= plan.endRow; r++) out.push({ row: r, outside: false });
  for (const r of plan.pinnedOutside) if (r > plan.endRow) out.push({ row: r, outside: true });
  return out;
}

/** Pre-indexes search hits by page once (O(H)) so each PageView looks up its hits in O(1). */
export function groupHitsByPage<T extends { readonly page: number }>(
  hits: readonly T[],
): Map<number, (T & { readonly i: number })[]> {
  const map = new Map<number, (T & { readonly i: number })[]>();
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    let bucket = map.get(h.page);
    if (!bucket) {
      bucket = [];
      map.set(h.page, bucket);
    }
    bucket.push({ ...h, i });
  }
  return map;
}

/** Computes the nearest `scrollTop` that keeps thumbnail `page` inside the sidebar scroll viewport. */
export function scrollTopForThumbNearest(
  index: ThumbLayoutIndex,
  page: number,
  listOffsetTop: number,
  currentScrollTop: number,
  clientHeight: number,
): number | null {
  if (index.pageCount === 0 || clientHeight <= 0) return null;
  const i = Math.max(0, Math.min(index.pageCount - 1, Math.floor(page)));
  const top = listOffsetTop + index.itemTop[i];
  const bottom = top + index.itemHeight[i];
  if (top < currentScrollTop) return Math.max(0, top - 8);
  if (bottom > currentScrollTop + clientHeight) return Math.max(0, bottom - clientHeight + 8);
  return null;
}
