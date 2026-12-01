import { type RefObject, useEffect, useState } from "react";
import { type AnnotInfo, engine, type FieldInfo, type LinkInfo } from "../api.ts";
import { useApp } from "../state.tsx";

/** The picture of the page, and what is drawn over it: annotations, form fields and links. */
export function usePageRendering(canvas: RefObject<HTMLCanvasElement | null>, index: number, visible: boolean) {
  const { zoom, doc } = useApp();
  const rev = doc?.rev ?? 0;
  const [rendered, setRendered] = useState<{ rev: number; zoom: number } | null>(null);
  const [annots, setAnnots] = useState<AnnotInfo[]>([]);
  const [fields, setFields] = useState<FieldInfo[]>([]);
  const [links, setLinks] = useState<LinkInfo[]>([]);

  // ---------- loading ----------
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rendered` is read only to skip work that is already done and to pick the debounce delay; this effect is what sets it, so listing it would re-run the effect after every render.
  useEffect(() => {
    if (!visible || !doc) return;
    if (rendered && rendered.rev === rev && rendered.zoom === zoom) return;
    let dead = false;
    const t = window.setTimeout(
      async () => {
        const dpr = window.devicePixelRatio || 1;
        try {
          const img = await engine.render(index, zoom * dpr);
          if (dead || !canvas.current) return;
          const c = canvas.current;
          c.width = img.width;
          c.height = img.height;
          c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.rgba), img.width, img.height), 0, 0);
          setRendered({ rev, zoom });
        } catch {
          /* document replaced along the way */
        }
      },
      rendered ? 120 : 0,
    );
    return () => {
      dead = true;
      window.clearTimeout(t);
    };
  }, [visible, rev, zoom, index, doc]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `rev` is a deliberate trigger: the annotations, fields and links are reloaded each time the document changes.
  useEffect(() => {
    if (!visible || !doc) return;
    let dead = false;
    engine
      .annotations(index)
      .then((a) => !dead && setAnnots(a.filter((x) => x.kind !== "Widget" && x.kind !== "Link")))
      .catch(() => {});
    engine
      .fields(index)
      .then((f) => !dead && setFields(f))
      .catch(() => {});
    engine
      .links(index)
      .then((l) => !dead && setLinks(l))
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [visible, rev, index, doc]);

  return { rendered, annots, fields, links };
}
