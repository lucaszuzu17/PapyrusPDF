// Reader with virtualized continuous scrolling, O(log N) layout index + Foxit-style Home screen.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { localeTag } from "../../shared/i18n.ts";
import { PapyrusLogo, PdfFileBadge } from "./BrandMark.tsx";
import { batchProcess } from "./features/batch.ts";
import { Icon } from "./icons.tsx";
import { type IndexedSearchHit, PageView } from "./PageView.tsx";
import { useApp } from "./state.tsx";
import {
  buildLayoutIndex,
  captureZoomAnchor,
  computeVirtualPlan,
  currentPageAtScroll,
  groupHitsByPage,
  isPageInRowRange,
  type LayoutIndex,
  rowsForVirtualPlan,
  scrollLeftForZoomAnchor,
  scrollTopForPage,
  scrollTopForZoomAnchor,
  VIEWER_PAD_X,
  VISIBLE_OVERSCAN_PX,
  visibleRowRange,
} from "./viewer/layout-index.ts";
import { viewerRenderQueue } from "./viewer/render-queue.ts";

const EMPTY_HITS: readonly IndexedSearchHit[] = [];
type WindowRange = { docKey: string; visStart: number; visEnd: number; mountStart: number; mountEnd: number };

export function Viewer() {
  const app = useApp();
  const { doc, zoom, gotoSignal, tool, layout } = app;
  const box = useRef<HTMLDivElement>(null);
  const viewportRef = useRef({ width: 1000, height: 800 });
  const scrollTopRef = useRef(0);
  const pan = useRef<{ x: number; y: number; l: number; t: number } | null>(null);
  const wheelAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const programmaticScroll = useRef<{ expectedTop: number; until: number } | null>(null);
  const [pinned, setPinned] = useState<Set<number>>(() => new Set());
  const [windowState, setWindowState] = useState<WindowRange>({
    docKey: "",
    visStart: 0,
    visEnd: 0,
    mountStart: 0,
    mountEnd: 0,
  });

  const pages = doc?.info.pages;
  const layoutIdx = useMemo(() => buildLayoutIndex(pages ?? [], zoom, layout), [pages, zoom, layout]);
  const docKey = doc ? `${doc.gen}:${doc.rev}:${layout}:${zoom}` : "";
  const hitsByPage = useMemo(() => groupHitsByPage(app.search.hits), [app.search.hits]);

  const onPinChange = useCallback((pageIndex: number, isPinned: boolean) => {
    setPinned((old) => {
      if (old.has(pageIndex) === isPinned) return old;
      const next = new Set(old);
      if (isPinned) next.add(pageIndex);
      else next.delete(pageIndex);
      return next;
    });
  }, []);

  const syncWindow = useCallback(
    (st: number, vh: number, idx: LayoutIndex, key: string) => {
      const [visStart, visEnd] = visibleRowRange(idx, st, vh, VISIBLE_OVERSCAN_PX);
      const { startRow: mountStart, endRow: mountEnd } = computeVirtualPlan(idx, st, vh, pinned);
      setWindowState((old) =>
        old.docKey === key &&
        old.visStart === visStart &&
        old.visEnd === visEnd &&
        old.mountStart === mountStart &&
        old.mountEnd === mountEnd
          ? old
          : { docKey: key, visStart, visEnd, mountStart, mountEnd },
      );
    },
    [pinned],
  );

  // Drop stale queued renders and pinned pages when switching documents.
  const docId = doc?.id ?? 0;
  const docGen = doc?.gen ?? 0;
  useEffect(() => {
    viewerRenderQueue.cancelAllExcept(docId, docGen);
    setPinned((old) => (old.size === 0 ? old : new Set()));
  }, [docId, docGen]);

  const liveRef = useRef({ layoutIdx, docKey, syncWindow });
  liveRef.current = { layoutIdx, docKey, syncWindow };

  // Available viewport size (for "fit width" and virtualization window).
  useEffect(() => {
    const el = box.current!;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      app.viewportWidth.current = w;
      const prevH = viewportRef.current.height;
      viewportRef.current = { width: w, height: h };
      if (h !== prevH && liveRef.current.docKey) {
        liveRef.current.syncWindow(el.scrollTop, h, liveRef.current.layoutIdx, liveRef.current.docKey);
      }
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [app.viewportWidth]); // a ref created once by the provider, so this still runs once

  const jumpToScrollTop = useCallback(
    (targetTop: number, idx: LayoutIndex, key: string) => {
      const el = box.current;
      if (!el) return;
      const vh = viewportRef.current.height || el.clientHeight;
      const expectedTop = Math.min(Math.max(0, targetTop), Math.max(0, idx.totalHeight - vh));
      programmaticScroll.current = { expectedTop, until: performance.now() + 250 };
      el.scrollTop = targetTop;
      scrollTopRef.current = expectedTop;
      syncWindow(expectedTop, vh, idx, key);
    },
    [syncWindow],
  );

  // Current page + visible window in O(log N) with zero DOM layout reads.
  const onScroll = () => {
    const el = box.current!;
    const st = el.scrollTop;
    scrollTopRef.current = st;
    const vh = viewportRef.current.height || el.clientHeight;
    syncWindow(st, vh, layoutIdx, docKey);
    const prog = programmaticScroll.current;
    if (prog) {
      if (performance.now() <= prog.until && Math.abs(st - prog.expectedTop) <= 2) return;
      programmaticScroll.current = null;
    }
    const cur = currentPageAtScroll(layoutIdx, st, vh);
    if (cur !== app.page) app.setPage(cur);
  };

  // Go to page (back from the organiser, the reader appears at the current page, not at the last "go to").
  const shown = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls only on explicit go-to or initial mount; listing `app.page` would fight user scrolling.
  useLayoutEffect(() => {
    if (!doc) return;
    const target = shown.current ? gotoSignal.page : app.page;
    shown.current = true;
    jumpToScrollTop(scrollTopForPage(layoutIdx, target), layoutIdx, docKey);
  }, [gotoSignal, docGen]);

  // Keep the current page in view when switching between single and double page layout.
  const prevLayout = useRef(layout);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only runs when `layout` toggles; listing `app.page` would fight user scrolling.
  useLayoutEffect(() => {
    if (prevLayout.current === layout) return;
    prevLayout.current = layout;
    if (doc) jumpToScrollTop(scrollTopForPage(layoutIdx, app.page), layoutIdx, docKey);
  }, [layout]);

  // Row-anchored zoom: preserves exact reading position with zero gap drift even at page 5,000.
  const prevZoomLayout = useRef<{ docGen: number; layout: typeof layout; index: LayoutIndex } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    const prev = prevZoomLayout.current;
    prevZoomLayout.current = doc ? { docGen: doc.gen, layout, index: layoutIdx } : null;
    if (!el || !doc) return;
    if (!prev || prev.docGen !== doc.gen || prev.layout !== layout || prev.index.zoom === layoutIdx.zoom) {
      syncWindow(el.scrollTop, viewportRef.current.height || el.clientHeight, layoutIdx, docKey);
      return;
    }
    const vw = viewportRef.current.width || el.clientWidth;
    const vh = viewportRef.current.height || el.clientHeight;
    const wheel = wheelAnchorRef.current;
    wheelAnchorRef.current = null;
    const anchor = captureZoomAnchor(prev.index, el.scrollTop, vh, wheel ? wheel.y : vh / 2);
    el.scrollLeft = scrollLeftForZoomAnchor(prev.index, layoutIdx, el.scrollLeft, vw, wheel ? wheel.x : vw / 2);
    jumpToScrollTop(scrollTopForZoomAnchor(layoutIdx, anchor), layoutIdx, docKey);
  }, [doc, layout, layoutIdx, docKey, jumpToScrollTop, syncWindow]);

  // Ctrl + mouse wheel = zoom anchored at the cursor.
  useEffect(() => {
    const el = box.current!;
    const h = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      wheelAnchorRef.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      app.setZoom((z) => z * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, [app]);

  if (!doc)
    return (
      <div className="viewer" ref={box}>
        <Welcome />
      </div>
    );

  // Project initial scroll position synchronously on doc/zoom/layout changes to avoid stale-page flashes.
  const vh = viewportRef.current.height;
  const activeScrollTop =
    windowState.docKey === docKey
      ? scrollTopRef.current
      : prevZoomLayout.current?.docGen === doc.gen && prevZoomLayout.current.layout === layout
        ? scrollTopForZoomAnchor(
            layoutIdx,
            captureZoomAnchor(prevZoomLayout.current.index, scrollTopRef.current, vh, vh / 2),
          )
        : scrollTopForPage(layoutIdx, app.page);
  const plan = computeVirtualPlan(layoutIdx, activeScrollTop, vh, pinned);
  const [visStart, visEnd] =
    windowState.docKey === docKey
      ? [windowState.visStart, windowState.visEnd]
      : visibleRowRange(layoutIdx, activeScrollTop, vh, VISIBLE_OVERSCAN_PX);
  const rowsToRender = rowsForVirtualPlan(plan);
  const pagesStyle = {
    paddingTop: plan.paddingTop,
    paddingBottom: plan.paddingBottom,
    minWidth: `max(100%, ${Math.ceil(layoutIdx.maxRowWidth + VIEWER_PAD_X * 2)}px)`,
  };
  const renderPage = (i: number) => (
    <PageView
      key={`${doc.gen}-${i}`}
      index={i}
      info={doc.info.pages[i]}
      visible={isPageInRowRange(layout, i, visStart, visEnd)}
      hits={hitsByPage.get(i) ?? EMPTY_HITS}
      onPinChange={onPinChange}
    />
  );

  return (
    <div
      className={tool === "hand" ? "viewer panning" : "viewer"}
      ref={box}
      onScroll={onScroll}
      onPointerDown={(e) => {
        if (tool !== "hand") return;
        pan.current = { x: e.clientX, y: e.clientY, l: box.current!.scrollLeft, t: box.current!.scrollTop };
        box.current!.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!pan.current) return;
        box.current!.scrollLeft = pan.current.l - (e.clientX - pan.current.x);
        box.current!.scrollTop = pan.current.t - (e.clientY - pan.current.y);
      }}
      onPointerUp={() => {
        pan.current = null;
      }}
    >
      <div className={layout === "double" ? "pages double" : "pages"} style={pagesStyle}>
        {rowsToRender.map(({ row: r, outside }) => {
          const rowStyle = outside ? { top: layoutIdx.rowTop[r] } : undefined;
          if (layout === "double") {
            const p0 = r * 2;
            const p1 = p0 + 1;
            return (
              <div className={outside ? "spread pinned-row" : "spread"} key={`${doc.gen}-s${r}`} style={rowStyle}>
                {renderPage(p0)}
                {p1 < doc.info.pageCount && renderPage(p1)}
              </div>
            );
          }
          return (
            <div className={outside ? "vrow pinned-row" : "vrow"} key={`${doc.gen}-r${r}`} style={rowStyle}>
              {renderPage(r)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

type RecentItem = Awaited<ReturnType<typeof window.papyrus.recentList>>[number];

export function Welcome() {
  const app = useApp();
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [filter, setFilter] = useState("");
  const [mode, setMode] = useState<"list" | "grid">("list");

  useEffect(() => {
    window.papyrus
      .recentList()
      .then(setRecent)
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? recent.filter((r) => r.name.toLowerCase().includes(q) || r.path.toLowerCase().includes(q)) : recent;
  }, [recent, filter]);

  const fmtDate = (ts: number) => {
    const d = new Date(ts);
    return `${d.toLocaleDateString(localeTag(app.lang))} ${d.toLocaleTimeString(localeTag(app.lang), { hour: "2-digit", minute: "2-digit" })}`;
  };

  const editPdfNow = async () => {
    await app.openFile();
    app.setTool("edittext");
  };

  return (
    <div className="home-screen">
      {/* Foxit-style side rail */}
      <aside className="home-rail">
        <div className="home-brand-card">
          <PapyrusLogo size={34} />
          <div>
            <b>PapyrusPDF</b>
            <small>100% Offline</small>
          </div>
        </div>
        <button type="button" className="home-nav-item on">
          <Icon name="home" size={16} /> {app.t("home.navHome")}
        </button>
        <button type="button" className="home-open-btn" onClick={() => app.openFile()}>
          <Icon name="open" size={16} /> {app.t("home.openFile")}
        </button>
        <button type="button" className="home-sec-btn" onClick={() => app.setFileMenuOpen(true, "appearance")}>
          <Icon name="sun" size={15} /> {app.t("file.appearance")}
        </button>
        <div className="grow" />
        <p className="home-rail-hint">{app.t("welcome.hint")}</p>
      </aside>

      {/* Foxit-style main area: Tool Assistant + Recent files */}
      <div className="home-main">
        <section className="home-tools">
          <header className="home-sec-head">
            <h2>{app.t("home.toolsHeading")}</h2>
            <span>({app.t("home.toolsSub")})</span>
          </header>

          <div className="home-tools-row">
            {/* biome-ignore lint/a11y/useSemanticElements: the card already has role, tabIndex and Enter handling; a <button> cannot hold its block layout without new styles. */}
            <div
              className="tool-card"
              onClick={editPdfNow}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") editPdfNow();
              }}
            >
              <span className="tc-icon red">
                <Icon name="editText" size={22} />
              </span>
              <div className="tc-body">
                <b>{app.t("home.toolEdit")}</b>
                <p>{app.t("home.toolEditDesc")}</p>
                <span className="tc-link">{app.t("home.useNow")}</span>
              </div>
            </div>

            {/* biome-ignore lint/a11y/useSemanticElements: the card already has role, tabIndex and Enter handling; a <button> cannot hold its block layout without new styles. */}
            <div
              className="tool-card"
              onClick={() => app.mergeFiles()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") app.mergeFiles();
              }}
            >
              <span className="tc-icon gold">
                <Icon name="merge" size={22} />
              </span>
              <div className="tc-body">
                <b>{app.t("home.toolMerge")}</b>
                <p>{app.t("home.toolMergeDesc")}</p>
                <span className="tc-link">{app.t("home.useNow")}</span>
              </div>
            </div>

            {/* biome-ignore lint/a11y/useSemanticElements: the card already has role, tabIndex and Enter handling; a <button> cannot hold its block layout without new styles. */}
            <div
              className="tool-card"
              onClick={() => app.newFromImages()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") app.newFromImages();
              }}
            >
              <span className="tc-icon ink">
                <Icon name="image" size={22} />
              </span>
              <div className="tc-body">
                <b>{app.t("home.toolImages")}</b>
                <p>{app.t("home.toolImagesDesc")}</p>
                <span className="tc-link">{app.t("home.useNow")}</span>
              </div>
            </div>

            {/* biome-ignore lint/a11y/useSemanticElements: the card already has role, tabIndex and Enter handling; a <button> cannot hold its block layout without new styles. */}
            <div
              className="tool-card"
              onClick={() => batchProcess(app)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") batchProcess(app);
              }}
            >
              <span className="tc-icon cream">
                <Icon name="batch" size={22} />
              </span>
              <div className="tc-body">
                <b>{app.t("home.toolBatch")}</b>
                <p>{app.t("home.toolBatchDesc")}</p>
                <span className="tc-link">{app.t("home.useNow")}</span>
              </div>
            </div>

            <div className="default-card">
              <b>{app.t("home.defaultTitle")}</b>
              <button type="button" className="default-btn" onClick={() => window.papyrus.openDefaultApps()}>
                {app.t("home.defaultBtn")}
              </button>
            </div>
          </div>
        </section>

        <section className="home-recents" aria-label={app.t("welcome.recentAria")}>
          <header className="home-rec-head">
            <h2>{app.t("welcome.recentTitle")}</h2>
            <div className="home-rec-tools">
              <input
                type="search"
                className="home-rec-filter"
                value={filter}
                placeholder={app.t("home.recentSearch")}
                onChange={(e) => setFilter(e.target.value)}
              />
              <button
                type="button"
                className={mode === "list" ? "on" : ""}
                title={app.t("home.viewList")}
                onClick={() => setMode("list")}
              >
                <Icon name="list" size={16} />
              </button>
              <button
                type="button"
                className={mode === "grid" ? "on" : ""}
                title={app.t("home.viewGrid")}
                onClick={() => setMode("grid")}
              >
                <Icon name="grid" size={16} />
              </button>
              {recent.length > 0 && (
                <button
                  type="button"
                  title={app.t("welcome.clearList")}
                  onClick={() => window.papyrus.recentClear().then(setRecent)}
                >
                  <Icon name="trash" size={16} />
                </button>
              )}
            </div>
          </header>

          {filtered.length === 0 ? (
            <div className="home-rec-empty">
              <PdfFileBadge size={42} />
              <p>{app.t("file.noRecent")}</p>
              <button type="button" className="primary" onClick={() => app.openFile()}>
                {app.t("welcome.openBtn")}
              </button>
            </div>
          ) : mode === "list" ? (
            <div className="home-rec-table">
              <div className="hrt-head">
                <span>{app.t("home.colName")}</span>
                <span>{app.t("home.colDate")}</span>
              </div>
              <ul>
                {filtered.map((r) => (
                  <li key={r.path}>
                    <button type="button" className="hrt-row" title={r.path} onClick={() => app.openFile(r.path)}>
                      <PdfFileBadge size={26} />
                      <div className="hrt-name">
                        <b>{r.name}</b>
                        <small>{r.path}</small>
                      </div>
                      <span className="hrt-date">
                        {fmtDate(r.when)}
                        {r.page > 0 && <em>{app.t("welcome.pageTag", { n: r.page + 1 })}</em>}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="rdel"
                      title={app.t("welcome.removeTip")}
                      aria-label={app.t("welcome.removeAria", { name: r.name })}
                      onClick={() => window.papyrus.recentRemove(r.path).then(setRecent)}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="home-rec-grid">
              {filtered.map((r) => (
                <div key={r.path} className="hrg-card">
                  <button type="button" className="hrg-open" title={r.path} onClick={() => app.openFile(r.path)}>
                    <PdfFileBadge size={40} />
                    <b>{r.name}</b>
                    <small>{fmtDate(r.when)}</small>
                  </button>
                  <button
                    type="button"
                    className="rdel"
                    title={app.t("welcome.removeTip")}
                    aria-label={app.t("welcome.removeAria", { name: r.name })}
                    onClick={() => window.papyrus.recentRemove(r.path).then(setRecent)}
                  >
                    <Icon name="close" size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
