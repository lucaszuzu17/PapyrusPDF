import type { I18nKey } from "../../../shared/i18n.ts";
import type { Tool, useApp } from "../state.tsx";

export type App = ReturnType<typeof useApp>;

export interface Cmd {
  id: string;
  labelKey: I18nKey;
  icon: string;
  tool?: Tool;
  run?: (a: App) => unknown;
  needsDoc?: boolean;
  enabled?: (a: App) => boolean;
  /** On/off button: shows as pressed when this returns true. */
  on?: (a: App) => boolean;
  titleKey?: I18nKey;
}

export interface Group {
  labelKey: I18nKey;
  cmds: (Cmd | "color" | "ocrlang" | "ocropts")[];
}

export interface Tab {
  id: string;
  labelKey: I18nKey;
  groups: Group[];
}

/** Target pages of the organise actions: the organiser's selection, or else the current page. */
export const targets = (a: App) => (a.view === "organize" && a.selectedPages.length ? a.selectedPages : [a.page]);
