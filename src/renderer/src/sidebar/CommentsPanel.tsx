import { useEffect, useState } from "react";
import type { I18nKey } from "../../../shared/i18n.ts";
import { type AnnotInfo, type CommentSummaryItem, engine } from "../api.ts";
import { exportComments } from "../features/convert.ts";
import { Icon } from "../icons.tsx";
import { useApp } from "../state.tsx";

const KIND_KEY: Record<string, I18nKey> = {
  Highlight: "kind.Highlight",
  Underline: "kind.Underline",
  StrikeOut: "kind.StrikeOut",
  Squiggly: "kind.Squiggly",
  Text: "kind.Text",
  FreeText: "kind.FreeText",
  Ink: "kind.Ink",
  Square: "kind.Square",
  Circle: "kind.Circle",
  Line: "kind.Line",
  Stamp: "kind.Stamp",
  Redact: "kind.Redact",
};

export function CommentsPanel() {
  const app = useApp();
  const [items, setItems] = useState<(AnnotInfo & { page: number; quote?: string })[] | null>(null);
  const [filterKind, setFilterKind] = useState("all");
  const [query, setQuery] = useState("");

  // biome-ignore lint/correctness/useExhaustiveDependencies: `app.doc?.rev` is a deliberate trigger: the comment list is reloaded each time the document changes.
  useEffect(() => {
    let dead = false;
    Promise.all([engine.allAnnotations(), engine.commentsSummary().catch(() => [] as CommentSummaryItem[])])
      .then(([anns, sum]) => {
        if (dead) return;
        const enriched = anns.map((a, i) => ({ ...a, quote: sum[i]?.quote ?? "" }));
        setItems(enriched);
      })
      .catch(() => !dead && setItems([]));
    return () => {
      dead = true;
    };
  }, [app.doc?.rev]);

  const kindLabel = (k: string) => (KIND_KEY[k] ? app.t(KIND_KEY[k]) : k);

  if (!items) return <p className="empty">{app.t("common.loading")}</p>;
  const kinds = [...new Set(items.map((a) => a.kind))];
  const q = query.trim().toLowerCase();
  const shown = items.filter((a) => {
    if (filterKind !== "all" && a.kind !== filterKind) return false;
    if (q && !`${a.contents} ${a.quote ?? ""} ${a.author} ${kindLabel(a.kind)}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div className="outline-wrap">
      {items.length > 0 && (
        <>
          <button type="button" className="outline-add" disabled={!!app.busy} onClick={() => exportComments(app)}>
            <Icon name="exportSummary" size={14} /> {app.t("side.exportComments")}
          </button>
          <div className="side-filter">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={app.t("side.filterCommentsPh")}
            />
            <select
              value={filterKind}
              onChange={(e) => setFilterKind(e.target.value)}
              aria-label={app.t("side.filterCommentsAria")}
            >
              <option value="all">{app.t("side.filterAll", { n: items.length })}</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
      {!shown.length ? (
        <p className="empty">{items.length ? app.t("side.commentsNoMatch") : app.t("side.commentsEmpty")}</p>
      ) : (
        <ul className="comments">
          {shown.map((a) => (
            <li key={`${a.page}-${a.id}`}>
              <button type="button" className="citem" onClick={() => app.goTo(a.page)}>
                <span
                  className="dot"
                  style={{
                    background: `rgb(${(a.color.length ? a.color : [0.5, 0.5, 0.5])
                      .slice(0, 3)
                      .map((v) => Math.round(v * 255))
                      .join(",")})`,
                  }}
                />
                <b>{kindLabel(a.kind)}</b>{" "}
                <small>
                  {app.t("common.pageShort")} {a.page + 1}
                </small>
                {a.quote && <span className="cquote">“{a.quote}”</span>}
                {a.contents && <span className="ctext">{a.contents}</span>}
              </button>
              <button
                type="button"
                className="cdel"
                title={app.t("common.delete")}
                onClick={() => app.mutate(app.t("common.deleting"), () => engine.deleteAnnotation(a.page, a.id))}
              >
                <Icon name="trash" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
