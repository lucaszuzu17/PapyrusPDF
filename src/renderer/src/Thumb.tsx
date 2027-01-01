// Page thumbnail rendered on demand through the shared render queue.
import { memo, useEffect, useRef, useState } from "react";
import { engineAt, type PageInfo } from "./api.ts";
import { useApp } from "./state.tsx";
import {
  formatScaleKey,
  type RenderToken,
  rgbaToImageData,
  tokensEqual,
  viewerRenderQueue,
} from "./viewer/render-queue.ts";

// Single shared IntersectionObserver for non-virtualized thumbnail grids (e.g. Organizer)
// instead of creating one observer per thumbnail.
const observerCallbacks = new WeakMap<Element, (visible: boolean) => void>();
let sharedObserver: IntersectionObserver | null = null;

function observeThumb(el: Element, cb: (visible: boolean) => void): () => void {
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          observerCallbacks.get(e.target)?.(e.isIntersecting);
        }
      },
      { rootMargin: "300px" },
    );
  }
  observerCallbacks.set(el, cb);
  sharedObserver.observe(el);
  return () => {
    observerCallbacks.delete(el);
    sharedObserver?.unobserve(el);
  };
}

interface ThumbCanvasProps {
  index: number;
  info: PageInfo;
  width: number;
  docId: number;
  docRev: number;
  docGen: number;
  /** When true (virtualized sidebar), skips IntersectionObserver because only near-viewport items mount. */
  eager?: boolean;
}

/** Pure memoized thumbnail canvas that does not subscribe to AppProvider context. */
export const ThumbCanvas = memo(function ThumbCanvas({
  index,
  info,
  width,
  docId,
  docRev,
  docGen,
  eager = false,
}: ThumbCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [seen, setSeen] = useState(eager);
  const scale = width / info.width;
  const h = info.height * scale;
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const scaleKey = formatScaleKey(scale, dpr);
  const tokenRef = useRef<RenderToken>({ docId, rev: docRev, gen: docGen, page: index, scaleKey });
  tokenRef.current = { docId, rev: docRev, gen: docGen, page: index, scaleKey };

  // Release canvas backing store immediately on unmount.
  useEffect(() => {
    return () => {
      const c = ref.current;
      if (c && (c.width !== 0 || c.height !== 0)) {
        c.width = 0;
        c.height = 0;
      }
    };
  }, []);

  useEffect(() => {
    if (eager) {
      setSeen(true);
      return;
    }
    const el = ref.current;
    if (!el) return;
    return observeThumb(el, (visible) => {
      if (visible) setSeen(true);
    });
  }, [eager]);

  useEffect(() => {
    if (!seen || docId <= 0) return;
    const token: RenderToken = { docId, rev: docRev, gen: docGen, page: index, scaleKey };
    let dead = false;
    const handle = viewerRenderQueue.enqueue({
      key: `thumb:${docId}:${docGen}:${index}:${width}`,
      priority: 1,
      token,
      run: () => engineAt(docId).render(index, scale * dpr),
    });
    handle.promise
      .then((res) => {
        if (dead || res.status !== "ok") return;
        if (!tokensEqual(res.token, tokenRef.current)) return;
        const c = ref.current;
        if (!c) return;
        const img = res.value;
        c.width = img.width;
        c.height = img.height;
        c.getContext("2d")!.putImageData(rgbaToImageData(img.rgba, img.width, img.height), 0, 0);
      })
      .catch(() => {});
    return () => {
      dead = true;
      handle.cancel();
    };
  }, [seen, docId, docRev, docGen, index, scale, dpr, scaleKey, width]);

  return <canvas ref={ref} className="thumb" style={{ width, height: h }} />;
});

export function Thumb({ index, info, width }: { index: number; info: PageInfo; width: number }) {
  const { doc } = useApp();
  if (!doc) return <canvas className="thumb" style={{ width, height: info.height * (width / info.width) }} />;
  return <ThumbCanvas index={index} info={info} width={width} docId={doc.id} docRev={doc.rev} docGen={doc.gen} />;
}
