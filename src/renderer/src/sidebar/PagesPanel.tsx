import { useEffect, useRef } from "react";
import { Thumb } from "../Thumb.tsx";
import { useApp } from "../state.tsx";

export function PagesPanel() {
  const app = useApp();
  const list = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `app.page` is a deliberate trigger: the active thumbnail is scrolled into view each time the page changes.
  useEffect(() => {
    list.current?.querySelector(".tp.on")?.scrollIntoView({ block: "nearest" });
  }, [app.page]);
  return (
    <div className="thumbs" ref={list}>
      {app.doc!.info.pages.map((p, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the thumbnail at position i is page i; a position key is the intended identity.
        <button type="button" key={i} className={i === app.page ? "tp on" : "tp"} onClick={() => app.goTo(i)}>
          <Thumb index={i} info={p} width={120} />
          <span>{p.label}</span>
        </button>
      ))}
    </div>
  );
}
