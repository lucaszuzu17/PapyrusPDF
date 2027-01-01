import { type RefObject, useEffect, useRef, useState } from "react";
import { type AnnotInfo, engineAt, type FieldInfo, type LinkInfo } from "../api.ts";
import { useApp } from "../state.tsx";
import {
  formatScaleKey,
  type RenderToken,
  rgbaToImageData,
  tokensEqual,
  viewerRenderQueue,
} from "../viewer/render-queue.ts";

/** Tracks `window.devicePixelRatio` changes (e.g. moving the window between 100% and 150% displays). */
function useDevicePixelRatio(): number {
  const [dpr, setDpr] = useState(() => (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1));
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    let mql: MediaQueryList | null = null;
    const attach = () => {
      const cur = window.devicePixelRatio || 1;
      setDpr((old) => (old === cur ? old : cur));
      mql = window.matchMedia(`(resolution: ${cur}dppx)`);
      mql.addEventListener("change", onChange);
    };
    const onChange = () => {
      mql?.removeEventListener("change", onChange);
      attach();
    };
    attach();
    return () => {
      mql?.removeEventListener("change", onChange);
    };
  }, []);
  return dpr;
}

/** Releases a canvas's GPU/RAM backing store immediately. */
function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas || (canvas.width === 0 && canvas.height === 0)) return;
  canvas.width = 0;
  canvas.height = 0;
}

/** The picture of the page, and what is drawn over it: annotations, form fields and links. */
export function usePageRendering(canvas: RefObject<HTMLCanvasElement | null>, index: number, visible: boolean) {
  const { zoom, doc } = useApp();
  const docId = doc?.id ?? 0;
  const rev = doc?.rev ?? 0;
  const gen = doc?.gen ?? 0;
  const dpr = useDevicePixelRatio();
  const scaleKey = formatScaleKey(zoom, dpr);

  const [rendered, setRendered] = useState<RenderToken | null>(null);
  const [annots, setAnnots] = useState<AnnotInfo[]>([]);
  const [fields, setFields] = useState<FieldInfo[]>([]);
  const [links, setLinks] = useState<LinkInfo[]>([]);

  const targetToken: RenderToken | null = doc ? { docId, rev, gen, page: index, scaleKey } : null;
  const targetTokenRef = useRef<RenderToken | null>(targetToken);
  targetTokenRef.current = targetToken;

  const metaLoadedRef = useRef<{ docId: number; rev: number; gen: number; page: number } | null>(null);

  // Release canvas backing store immediately when this page unmounts.
  useEffect(() => {
    const ref = canvas;
    return () => releaseCanvas(ref.current);
  }, [canvas]);

  // ---------- bitmap loading ----------
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rendered` is read only to skip work already done and to pick the zoom debounce; listing it would re-run this effect after every render.
  useEffect(() => {
    if (!doc) return;
    if (!visible) {
      // Release offscreen canvas backing stores so scrolling through large PDFs stays bounded in RAM.
      releaseCanvas(canvas.current);
      if (rendered !== null) setRendered(null);
      return;
    }
    const token: RenderToken = { docId, rev, gen, page: index, scaleKey };
    if (tokensEqual(rendered, token)) return;

    const zoomOnlyChange =
      rendered !== null &&
      rendered.docId === docId &&
      rendered.rev === rev &&
      rendered.gen === gen &&
      rendered.page === index &&
      rendered.scaleKey !== scaleKey;
    const delay = zoomOnlyChange ? 100 : 0;

    let dead = false;
    let cancelJob: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      if (dead) return;
      const handle = viewerRenderQueue.enqueue({
        key: `page:${docId}:${gen}:${index}`,
        priority: 0,
        token,
        run: () => engineAt(docId).render(index, zoom * dpr),
      });
      cancelJob = handle.cancel;
      handle.promise
        .then((res) => {
          if (dead || res.status !== "ok") return;
          if (!tokensEqual(res.token, targetTokenRef.current)) return;
          const c = canvas.current;
          if (!c) return;
          const img = res.value;
          c.width = img.width;
          c.height = img.height;
          c.getContext("2d")!.putImageData(rgbaToImageData(img.rgba, img.width, img.height), 0, 0);
          setRendered(res.token);
        })
        .catch(() => {
          /* document replaced or closed along the way */
        });
    }, delay);

    return () => {
      dead = true;
      window.clearTimeout(timer);
      cancelJob?.();
    };
  }, [visible, docId, rev, gen, zoom, dpr, scaleKey, index, doc]);

  // ---------- annotations, fields and links ----------
  useEffect(() => {
    if (!visible || !doc) return;
    const loaded = metaLoadedRef.current;
    if (loaded && loaded.docId === docId && loaded.rev === rev && loaded.gen === gen && loaded.page === index) return;

    let dead = false;
    const eng = engineAt(docId);
    Promise.all([
      eng.annotations(index).catch(() => null),
      eng.fields(index).catch(() => null),
      eng.links(index).catch(() => null),
    ]).then(([a, f, l]) => {
      if (dead) return;
      const cur = targetTokenRef.current;
      if (!cur || cur.docId !== docId || cur.rev !== rev || cur.gen !== gen || cur.page !== index) return;
      if (a !== null) setAnnots(a.filter((x) => x.kind !== "Widget" && x.kind !== "Link"));
      if (f !== null) setFields(f);
      if (l !== null) setLinks(l);
      if (a !== null && f !== null && l !== null) {
        metaLoadedRef.current = { docId, rev, gen, page: index };
      }
    });

    return () => {
      dead = true;
    };
  }, [visible, docId, rev, gen, index, doc]);

  return { rendered, annots, fields, links };
}
