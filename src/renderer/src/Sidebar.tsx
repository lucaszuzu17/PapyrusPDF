// Side panel: thumbnails, bookmarks, comments, attachments, layers and search.
import type { I18nKey } from "../../shared/i18n.ts";
import { Icon } from "./icons.tsx";
import { AttachmentsPanel } from "./sidebar/AttachmentsPanel.tsx";
import { CommentsPanel } from "./sidebar/CommentsPanel.tsx";
import { LayersPanel } from "./sidebar/LayersPanel.tsx";
import { OutlinePanel } from "./sidebar/OutlinePanel.tsx";
import { PagesPanel } from "./sidebar/PagesPanel.tsx";
import { SearchPanel } from "./sidebar/SearchPanel.tsx";
import { type Panel, useApp } from "./state.tsx";

const TABS: { id: Exclude<Panel, null>; icon: string; labelKey: I18nKey }[] = [
  { id: "pages", icon: "pages", labelKey: "side.pages" },
  { id: "outline", icon: "bookmark", labelKey: "side.outline" },
  { id: "comments", icon: "comments", labelKey: "side.comments" },
  { id: "attachments", icon: "attachments", labelKey: "side.attachments" },
  { id: "layers", icon: "layers", labelKey: "side.layers" },
  { id: "search", icon: "search", labelKey: "side.search" },
];

export function Sidebar() {
  const app = useApp();
  if (!app.doc) return null;
  return (
    <aside className="sidebar">
      <div className="side-tabs">
        {TABS.map((x) => (
          <button
            type="button"
            key={x.id}
            title={app.t(x.labelKey)}
            className={app.panel === x.id ? "on" : ""}
            onClick={() => app.setPanel(app.panel === x.id ? null : x.id)}
          >
            <Icon name={x.icon} />
          </button>
        ))}
      </div>
      {app.panel && (
        <div className="side-body">
          <h3>{app.t(TABS.find((x) => x.id === app.panel)!.labelKey)}</h3>
          {app.panel === "pages" && <PagesPanel />}
          {app.panel === "outline" && <OutlinePanel />}
          {app.panel === "comments" && <CommentsPanel />}
          {app.panel === "attachments" && <AttachmentsPanel />}
          {app.panel === "layers" && <LayersPanel />}
          {app.panel === "search" && <SearchPanel />}
        </div>
      )}
    </aside>
  );
}
