// Foxit-style ribbon (in the PapyrusPDF icon colours): File (Backstage) + Tabs → Groups → Commands.
import { useEffect, useState } from "react";
import { Icon } from "./icons.tsx";
import { commentTab } from "./ribbon/comment-tab.ts";
import { convertTab } from "./ribbon/convert-tab.ts";
import { editTab } from "./ribbon/edit-tab.ts";
import { fillTab } from "./ribbon/fill-tab.ts";
import { homeTab } from "./ribbon/home-tab.ts";
import { ocrTab } from "./ribbon/ocr-tab.ts";
import { organizeTab } from "./ribbon/organize-tab.ts";
import { protectTab } from "./ribbon/protect-tab.ts";
import type { Tab } from "./ribbon/ribbon-types.ts";
import { viewTab } from "./ribbon/view-tab.ts";
import { type RGB, useApp } from "./state.tsx";
import { ocrLangOptions } from "./state/ocr-lang.ts";
import { tts, type TtsState } from "./tts.ts";

const TABS: Tab[] = [homeTab, convertTab, commentTab, editTab, organizeTab, viewTab, fillTab, protectTab, ocrTab];

const SWATCHES: RGB[] = [
  [1, 0.85, 0],
  [0.4, 0.85, 0.3],
  [0.3, 0.7, 1],
  [1, 0.45, 0.6],
  [0.85, 0, 0],
  [0, 0.3, 0.8],
  [0, 0, 0],
];

const css = (c: RGB) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;

export function Ribbon() {
  const a = useApp();
  const [tab, setTab] = useState("home");
  const [collapsed, setCollapsed] = useState(false);
  const [, setTtsTick] = useState<TtsState>(() => tts.snapshot());
  useEffect(() => tts.subscribe(setTtsTick), []);
  const active = TABS.find((x) => x.id === tab)!;
  const ocrOpts = ocrLangOptions(a.lang);
  return (
    <header className={collapsed ? "ribbon collapsed" : "ribbon"}>
      {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: changing the <nav> element would change the landmark screen readers announce; kept as is in this formatting-only pass. */}
      <nav className="ribbon-tabs" role="tablist">
        <button
          type="button"
          className={a.fileMenuOpen ? "file-tab on" : "file-tab"}
          onClick={() => a.setFileMenuOpen(!a.fileMenuOpen)}
        >
          {a.t("tab.file")}
        </button>

        {TABS.map((x) => (
          <button
            type="button"
            key={x.id}
            role="tab"
            aria-selected={x.id === tab && !a.fileMenuOpen}
            className={x.id === tab && !a.fileMenuOpen ? "on" : ""}
            onClick={() => {
              a.setFileMenuOpen(false);
              setTab(x.id);
              if (collapsed) setCollapsed(false);
            }}
          >
            {a.t(x.labelKey)}
          </button>
        ))}

        <div className="ribbon-right">
          <button
            type="button"
            className="collapse-btn"
            title={a.t(collapsed ? "ribbon.expand" : "ribbon.collapse")}
            onClick={() => setCollapsed((v) => !v)}
          >
            <Icon name={collapsed ? "chevDown" : "chevUp"} size={14} />
          </button>
        </div>
      </nav>

      {!collapsed && (
        <div className="ribbon-body" role="toolbar">
          {active.groups.map((g) => (
            <section key={g.labelKey} className="rgroup">
              <div className="rgroup-cmds">
                {g.cmds.map((c) =>
                  c === "ocrlang" ? (
                    <label key="ocrlang" className="ocrlang">
                      <Icon name="language" size={20} />
                      <select
                        aria-label={a.t("ribbon.ocrLangAria")}
                        value={a.ocrLang}
                        disabled={!!a.busy}
                        onChange={(e) => a.setOcrLang(e.target.value)}
                      >
                        {ocrOpts.map((l) => (
                          <option key={l.value} value={l.value}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : c === "ocropts" ? (
                    <div key="ocropts" className="ocropts">
                      <select
                        aria-label={a.t("ribbon.ocrQualAria")}
                        value={a.ocrQuality}
                        disabled={!!a.busy}
                        onChange={(e) => a.setOcrQuality(e.target.value as "neural" | "best" | "fast")}
                      >
                        <option value="neural">{a.t("ribbon.ocrNeural")}</option>
                        <option value="best">{a.t("ribbon.ocrBest")}</option>
                        <option value="fast">{a.t("ribbon.ocrFast")}</option>
                      </select>
                      <label title={a.t("ribbon.ocrCleanupTip")}>
                        <input
                          type="checkbox"
                          checked={a.ocrCleanup}
                          disabled={!!a.busy}
                          onChange={(e) => a.setOcrCleanup(e.target.checked)}
                        />
                        {a.t("ribbon.ocrCleanup")}
                      </label>
                    </div>
                  ) : c === "color" ? (
                    <div key="color" className="swatches">
                      {SWATCHES.map((s) => (
                        <button
                          type="button"
                          key={s.join()}
                          title={a.t("ribbon.swatchTip")}
                          className={s.join() === a.color.join() ? "sw on" : "sw"}
                          style={{ background: css(s) }}
                          onClick={() => a.setColor(s)}
                        />
                      ))}
                    </div>
                  ) : (
                    <button
                      type="button"
                      key={c.id}
                      className={(c.tool && a.tool === c.tool) || c.on?.(a) ? "rbtn on" : "rbtn"}
                      title={c.titleKey ? a.t(c.titleKey) : a.t(c.labelKey)}
                      aria-pressed={c.on ? !!c.on(a) : undefined}
                      disabled={(c.needsDoc && !a.doc) || (c.enabled ? !c.enabled(a) : false) || !!a.busy}
                      onClick={() => {
                        if (c.tool) {
                          a.setHomeOpen(false);
                          a.setTool(c.tool);
                          a.setView("read");
                        }
                        c.run?.(a);
                      }}
                    >
                      <Icon name={c.icon} size={22} />
                      <span>{a.t(c.labelKey)}</span>
                    </button>
                  ),
                )}
              </div>
              <div className="rgroup-label">{a.t(g.labelKey)}</div>
            </section>
          ))}
        </div>
      )}
    </header>
  );
}
