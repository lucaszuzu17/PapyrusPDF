import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type I18nKey, type LangPref, localeTag, resolveLang, translate, type UiLang } from "../../../shared/i18n.ts";
import { LANG_KEY, store, stored } from "./storage.ts";

/** The language of the interface: the system's, or the one the person chose. */
export function useLanguage() {
  const [uiLangPref, setUiLangPrefRaw] = useState<LangPref>(() => {
    const v = stored(LANG_KEY);
    return v === "pt" || v === "en" || v === "es" ? v : "auto";
  });
  const [systemLocale, setSystemLocale] = useState<string>(() =>
    typeof navigator !== "undefined" ? navigator.language : "en-US",
  );
  const systemLang = useMemo(() => resolveLang("auto", systemLocale), [systemLocale]);
  const lang = useMemo(() => resolveLang(uiLangPref, systemLocale), [uiLangPref, systemLocale]);
  const t = useCallback((key: I18nKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
  const langRef = useRef<UiLang>(lang);
  langRef.current = lang;
  const tRef = useRef(t);
  tRef.current = t;

  const setUiLang = useCallback((pref: LangPref) => {
    setUiLangPrefRaw(pref);
    store(LANG_KEY, pref);
  }, []);

  useEffect(() => {
    window.papyrus
      .getSystemLocale()
      .then((loc) => {
        if (loc) setSystemLocale(loc);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    document.documentElement.lang = localeTag(lang);
    window.papyrus.setUiLang(uiLangPref).catch(() => {});
  }, [lang, uiLangPref]);

  return { uiLangPref, lang, systemLang, t, langRef, tRef, setUiLang };
}

export type Language = ReturnType<typeof useLanguage>;
