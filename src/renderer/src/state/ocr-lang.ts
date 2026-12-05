import { type I18nKey, translate, type UiLang } from "../../../shared/i18n.ts";

/** Codes of the OCR languages that come with the program (Tesseract codes; "+" combines). */
export const OCR_LANG_VALUES = ["por", "eng", "spa", "por+eng", "por+spa", "eng+spa"] as const;
export function ocrLangOptions(lang: UiLang): { value: string; label: string }[] {
  return OCR_LANG_VALUES.map((value) => ({ value, label: translate(lang, `ocrLang.${value}` as I18nKey) }));
}
