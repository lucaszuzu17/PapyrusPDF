// Organiser: grid of thumbnails with multiple selection and drag to reorder.
import { useState } from "react";
import { engine } from "./api.ts";
import { useApp } from "./state.tsx";
import { Thumb } from "./Thumb.tsx";

// Thumbnail drag. Files that come from Explorer do not have this type and pass straight
// to the window (which opens them), instead of being taken for a page reorder.
const PAGE_DRAG = "application/x-papyrus-page";
const isPageDrag = (e: React.DragEvent) => [...e.dataTransfer.types].includes(PAGE_DRAG);
const draggedPage = (e: React.DragEvent): number | null => {
  if (!isPageDrag(e)) return null;
  const raw = e.dataTransfer.getData(PAGE_DRAG);
  const v = Number(raw);
  return raw !== "" && Number.isInteger(v) && v >= 0 ? v : null;
};

export function Organizer() {
  const app = useApp();
  const { doc, selectedPages: sel, setSelectedPages: setSel } = app;
  const [anchor, setAnchor] = useState(0);
  const [dropAt, setDropAt] = useState<number | null>(null);
  if (!doc) return null;
  const n = doc.info.pageCount;

  const click = (i: number, e: React.MouseEvent) => {
    if (e.shiftKey) {
      const [a, b] = [Math.min(anchor, i), Math.max(anchor, i)];
      setSel(Array.from({ length: b - a + 1 }, (_, k) => a + k));
    } else if (e.ctrlKey || e.metaKey) {
      setSel(sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i]);
      setAnchor(i);
    } else {
      setSel([i]);
      setAnchor(i);
    }
    app.setPage(i);
  };

  const drop = async (target: number, dragged: number) => {
    setDropAt(null);
    if (dragged >= n) return;
    const moving = sel.includes(dragged) ? [...sel].sort((a, b) => a - b) : [dragged];
    const rest = Array.from({ length: n }, (_, i) => i).filter((i) => !moving.includes(i));
    const before = rest.filter((i) => i < target).length;
    const order = [...rest.slice(0, before), ...moving, ...rest.slice(before)];
    if (order.every((v, i) => v === i)) return;
    await app.mutate(app.t("org.reordering"), () => engine.reorderPages(order));
    setSel(moving.map((_, k) => before + k));
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: a click on the empty background clears the selection, a mouse-only convenience; the keyboard has its own way to select.
    <div
      className="organizer"
      onClick={(e) => {
        if (e.target === e.currentTarget) setSel([]);
      }}
    >
      <p className="org-hint">
        {app.t("org.hintBefore")}
        <b>{app.t("tab.organize")}</b>
        {app.t("org.hintAfter")} {sel.length > 0 && <b>{app.t("org.selected", { n: sel.length })}</b>}
      </p>
      <div className="org-grid">
        {doc.info.pages.map((p, i) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: page tiles are picked with the mouse and dragged; giving them a role and key handling would change this screen's keyboard flow.
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: the tile at position i is page i; after a reorder the pages reload, so a position key is the intended identity.
            key={i}
            className={`org-item${sel.includes(i) ? " on" : ""}${dropAt === i ? " drop" : ""}`}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(PAGE_DRAG, String(i));
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (!isPageDrag(e)) return;
              e.preventDefault();
              setDropAt(i);
            }}
            onDragLeave={() => setDropAt((d) => (d === i ? null : d))}
            onDrop={(e) => {
              const from = draggedPage(e);
              if (from === null) return;
              e.preventDefault();
              drop(i, from);
            }}
            onClick={(e) => click(i, e)}
            onDoubleClick={() => {
              app.setView("read");
              app.goTo(i);
            }}
          >
            <Thumb index={i} info={p} width={150} />
            <span>{p.label}</span>
          </div>
        ))}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a drop target for dragged pages only; it has no click or keyboard action. */}
        <div
          className={`org-end${dropAt === n ? " drop" : ""}`}
          onDragOver={(e) => {
            if (!isPageDrag(e)) return;
            e.preventDefault();
            setDropAt(n);
          }}
          onDrop={(e) => {
            const from = draggedPage(e);
            if (from === null) return;
            e.preventDefault();
            drop(n, from);
          }}
        >
          {app.t("org.dropEnd")}
        </div>
      </div>
    </div>
  );
}
