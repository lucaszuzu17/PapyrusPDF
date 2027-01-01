import { type Dispatch, type SetStateAction, useEffect, useRef } from "react";
import { engine } from "../api.ts";
import type { App, FlatChar } from "./page-types.ts";

/** The keys of the page: Delete removes the selected annotation, Ctrl+C copies the selected text. */
export function usePageKeys(
  app: App,
  index: number,
  selAnnot: number | null,
  setSelAnnot: Dispatch<SetStateAction<number | null>>,
  range: FlatChar[],
  selectedText: () => string,
): void {
  const selectedTextRef = useRef(selectedText);
  selectedTextRef.current = selectedText;
  const hasSelection = range.length > 0;

  // delete the selected annotation with Delete
  useEffect(() => {
    if (selAnnot === null) return;
    const h = (e: KeyboardEvent) => {
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        const id = selAnnot;
        setSelAnnot(null);
        app.mutate(app.t("common.deleting"), () => engine.deleteAnnotation(index, id));
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [selAnnot, index, app, setSelAnnot]);

  // Ctrl+C copies the selection
  useEffect(() => {
    if (!hasSelection) return;
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        navigator.clipboard.writeText(selectedTextRef.current());
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [hasSelection]);
}
