import { app, type BrowserWindow } from "electron";
import { type I18nKey, type LangPref, resolveLang, translate, type UiLang } from "../shared/i18n.ts";
import { createTestHook, type TestHook } from "./test-hook.ts";

// Every test-only path in src/main/ is behind `__E2E_BUILD__`, so the published build drops it (see test-hook.ts).
export const testHook: TestHook | null = __E2E_BUILD__ ? createTestHook(process.env, app.isPackaged) : null;

/** What the parts of the main process share: the window, and what the user interface has told them. */
export const state: {
  win: BrowserWindow | null;
  dirty: boolean;
  pendingPath: string | null;
  rendererReady: boolean;
  activeDoc: number;
  uiLangPref: LangPref;
} = {
  win: null,
  dirty: false,
  pendingPath: null,
  rendererReady: false, // is the interface already listening to "open-path"?
  /** Tab in front (the interface reports each switch); it is the default document of the calls. */
  activeDoc: 0,
  uiLangPref: "auto",
};

export const curLang = (): UiLang => resolveLang(state.uiLangPref, app.getLocale());
export const mt = (key: I18nKey, vars?: Record<string, string | number>) => translate(curLang(), key, vars);
