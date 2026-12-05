// 100% offline internationalisation (Portuguese, English and Spanish) following the system language.

import { en } from "./i18n/en.ts";
import { es } from "./i18n/es.ts";
import { pt } from "./i18n/pt.ts";

export type UiLang = "pt" | "en" | "es";
export type LangPref = "auto" | UiLang;

/** Resolves the preference ("auto" or a fixed language) to one of the supported languages. */
export function resolveLang(pref: LangPref | string | null | undefined, systemLocale?: string): UiLang {
  if (pref === "pt" || pref === "en" || pref === "es") return pref;
  const raw = (systemLocale ?? (typeof navigator !== "undefined" ? navigator.language : "") ?? "").trim().toLowerCase();
  if (raw.startsWith("pt")) return "pt";
  if (raw.startsWith("es")) return "es";
  return "en";
}

export function localeTag(lang: UiLang): string {
  return lang === "pt" ? "pt-BR" : lang === "es" ? "es-ES" : "en-US";
}

/** A language the app has, for a value from outside (a message between processes); anything else is Portuguese. */
export function asUiLang(value: unknown): UiLang {
  return value === "en" || value === "es" ? value : "pt";
}

// Some versions of the system's date formatter put a narrow no-break space (U+202F) before AM/PM. The fonts
// the engine writes dates with have no such character, and would show "?" instead.
const plainSpaces = (text: string): string => text.replace(/\p{Space_Separator}/gu, " ");

/** A date as the language writes it, with plain spaces only. */
export function formatDate(date: Date, lang: UiLang): string {
  return plainSpaces(date.toLocaleDateString(localeTag(lang)));
}

/** A date and time as the language writes them, with plain spaces only. */
export function formatDateTime(date: Date, lang: UiLang): string {
  return plainSpaces(date.toLocaleString(localeTag(lang)));
}

export function defaultOcrLang(lang: UiLang): string {
  return lang === "pt" ? "por" : lang === "es" ? "spa" : "eng";
}

export function formatDecimal(value: number, digits: number, lang: UiLang): string {
  const s = value.toFixed(digits);
  return lang === "en" ? s : s.replace(".", ",");
}

export function formatBytes(bytes: number, lang: UiLang): string {
  if (bytes >= 1048576) return `${formatDecimal(bytes / 1048576, 1, lang)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export type I18nKey = keyof typeof pt;

export const DICTS: Record<UiLang, Record<I18nKey, string>> = { pt, en, es };

export function translate(lang: UiLang, key: I18nKey, vars?: Record<string, string | number>): string {
  let out = DICTS[lang][key] ?? DICTS.pt[key];
  if (vars) {
    out = out.replace(/\{([a-zA-Z0-9_]+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  }
  return out;
}
