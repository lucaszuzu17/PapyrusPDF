import { useEffect, useRef, useState } from "react";
import { engine } from "../api.ts";
import { Icon } from "../icons.tsx";
import { useApp } from "../state.tsx";

export function SearchPanel() {
  const app = useApp();
  const [q, setQ] = useState(app.search.query);
  const [rep, setRep] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const byPage = new Map<number, number>();
  for (const h of app.search.hits) byPage.set(h.page, (byPage.get(h.page) ?? 0) + 1);

  const doReplace = async (scope: "page" | "all") => {
    const needle = (input.current?.value ?? q).trim();
    if (!needle) {
      app.notify(app.t("side.replaceNeedQuery"));
      return;
    }
    let res: { count: number; pages: number } | null = null;
    const ok = await app.mutate(app.t("side.replacing"), async () => {
      const r = await engine.replaceText(needle, rep, {
        page: scope === "page" ? app.page : undefined,
        matchCase,
      });
      res = { count: r.count, pages: r.pages };
      return r;
    });
    if (ok && res) {
      const { count, pages } = res as { count: number; pages: number };
      if (!count) app.notify(app.t("side.replaceNone"));
      else {
        app.notify(app.t("side.replaceDone", { count, pages }));
        if (app.search.query) app.runSearch(needle);
      }
    }
  };

  return (
    <div className="search">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = input.current?.value ?? q;
          if (v === app.search.query && app.search.hits.length) app.stepSearch(1);
          else app.runSearch(v);
        }}
      >
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={app.t("side.searchPh")} />
        <button type="submit" title={app.t("side.search")}>
          <Icon name="search" size={16} />
        </button>
      </form>
      <div className="replace-box">
        <input value={rep} onChange={(e) => setRep(e.target.value)} placeholder={app.t("side.replacePh")} />
        <label className="rep-case">
          <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} />{" "}
          {app.t("side.matchCase")}
        </label>
        <div className="rep-btns">
          <button type="button" disabled={!!app.busy || !q.trim()} onClick={() => doReplace("page")}>
            {app.t("side.replacePage")}
          </button>
          <button type="button" className="primary" disabled={!!app.busy || !q.trim()} onClick={() => doReplace("all")}>
            {app.t("side.replaceAll")}
          </button>
        </div>
      </div>
      {app.search.hits.length > 0 && (
        <>
          <div className="snav">
            <span>{app.t("side.searchCount", { cur: app.search.active + 1, total: app.search.hits.length })}</span>
            <button type="button" onClick={() => app.stepSearch(-1)}>
              <Icon name="chevL" size={16} />
            </button>
            <button type="button" onClick={() => app.stepSearch(1)}>
              <Icon name="chevR" size={16} />
            </button>
          </div>
          <ul className="sresults">
            {[...byPage].map(([p, n]) => (
              <li key={p}>
                <button type="button" onClick={() => app.goTo(p)}>
                  {app.t("common.page")} {p + 1} <small>({n})</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
