import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { PageInfo } from "../api.ts";
import { useApp } from "../state.tsx";
import { ThumbCanvas } from "../Thumb.tsx";
import {
  buildThumbLayoutIndex,
  scrollTopForThumbNearest,
  THUMB_OVERSCAN_PX,
  THUMB_VIRTUALIZE_THRESHOLD,
  THUMB_WIDTH,
  visibleThumbRange,
} from "../viewer/layout-index.ts";

interface ThumbItemProps {
  index: number;
  info: PageInfo;
  active: boolean;
  docId: number;
  docRev: number;
  docGen: number;
  onGoTo: (page: number) => void;
}

const ThumbItem = memo(function ThumbItem({ index, info, active, docId, docRev, docGen, onGoTo }: ThumbItemProps) {
  return (
    <button type="button" className={active ? "tp on" : "tp"} onClick={() => onGoTo(index)}>
      <ThumbCanvas index={index} info={info} width={THUMB_WIDTH} docId={docId} docRev={docRev} docGen={docGen} eager />
      <span>{info.label}</span>
    </button>
  );
});

export function PagesPanel() {
  const app = useApp();
  const doc = app.doc!;
  const listRef = useRef<HTMLDivElement>(null);
  const pages = doc.info.pages;
  const thumbIdx = useMemo(() => buildThumbLayoutIndex(pages), [pages]);
  const virtualized = pages.length > THUMB_VIRTUALIZE_THRESHOLD;

  const [range, setRange] = useState<[number, number]>(() =>
    virtualized ? visibleThumbRange(thumbIdx, 0, 700, THUMB_OVERSCAN_PX) : [0, Math.max(-1, pages.length - 1)],
  );

  // Track the enclosing `.side-body` scroll position & height with a single listener.
  useEffect(() => {
    const list = listRef.current;
    const scroller = list?.parentElement;
    if (!virtualized) {
      setRange([0, Math.max(-1, pages.length - 1)]);
      return;
    }
    if (!list || !scroller) return;
    const update = () => {
      const offset = list.offsetTop;
      const relScroll = Math.max(0, scroller.scrollTop - offset);
      const [s, e] = visibleThumbRange(thumbIdx, relScroll, scroller.clientHeight || 700, THUMB_OVERSCAN_PX);
      setRange((old) => (old[0] === s && old[1] === e ? old : [s, e]));
    };
    const ro = new ResizeObserver(update);
    ro.observe(scroller);
    scroller.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      ro.disconnect();
      scroller.removeEventListener("scroll", update);
    };
  }, [virtualized, thumbIdx, pages.length]);

  // Keep the active page's thumbnail in view when the current page changes.
  useEffect(() => {
    const list = listRef.current;
    const scroller = list?.parentElement;
    if (!list || !scroller) return;
    if (!virtualized) {
      list.querySelector(".tp.on")?.scrollIntoView({ block: "nearest" });
      return;
    }
    const nextTop = scrollTopForThumbNearest(
      thumbIdx,
      app.page,
      list.offsetTop,
      scroller.scrollTop,
      scroller.clientHeight,
    );
    if (nextTop !== null) {
      scroller.scrollTop = nextTop;
      const relScroll = Math.max(0, nextTop - list.offsetTop);
      const [s, e] = visibleThumbRange(thumbIdx, relScroll, scroller.clientHeight || 700, THUMB_OVERSCAN_PX);
      setRange((old) => (old[0] === s && old[1] === e ? old : [s, e]));
    }
  }, [app.page, virtualized, thumbIdx]);

  const start = virtualized ? Math.max(0, Math.min(range[0], Math.max(0, pages.length - 1))) : 0;
  const end = virtualized ? Math.max(start, Math.min(range[1], pages.length - 1)) : pages.length - 1;
  const padTop = virtualized && pages.length > 0 ? thumbIdx.itemTop[start] : 0;
  const padBottom =
    virtualized && pages.length > 0
      ? Math.max(0, thumbIdx.totalHeight - (thumbIdx.itemTop[end] + thumbIdx.itemHeight[end]))
      : 0;

  const items = [];
  for (let i = start; i <= end; i++) {
    items.push(
      <ThumbItem
        key={`${doc.gen}-${i}`}
        index={i}
        info={pages[i]}
        active={i === app.page}
        docId={doc.id}
        docRev={doc.rev}
        docGen={doc.gen}
        onGoTo={app.goTo}
      />,
    );
  }

  return (
    <div
      className="thumbs"
      ref={listRef}
      style={virtualized ? { paddingTop: padTop, paddingBottom: padBottom } : undefined}
    >
      {items}
    </div>
  );
}
