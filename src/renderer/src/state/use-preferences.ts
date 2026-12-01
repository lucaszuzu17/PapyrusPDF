import { useCallback, useEffect, useState } from "react";
import { defaultOcrLang, type UiLang } from "../../../shared/i18n.ts";
import type { Layout, ReadMode } from "../state.tsx";
import { OCR_LANG_VALUES } from "./ocr-lang.ts";
import {
  LAYOUT_KEY,
  OCR_CLEANUP_KEY,
  OCR_KEY,
  OCR_QUALITY_KEY,
  READMODE_KEY,
  SIG_KEY,
  store,
  stored,
} from "./storage.ts";

/** The choices the app remembers between sessions: layout, reading mode, signature and OCR. */
export function usePreferences(lang: UiLang) {
  const [layout, setLayoutRaw] = useState<Layout>(() => (stored(LAYOUT_KEY) === "double" ? "double" : "single"));
  const [readMode, setReadModeRaw] = useState<ReadMode>(() => {
    const v = stored(READMODE_KEY);
    return v === "sepia" || v === "dark" ? v : "normal";
  });
  const [signature, setSignatureRaw] = useState<string | null>(() => stored(SIG_KEY));
  const [ocrLang, setOcrLangRaw] = useState<string>(() => {
    const v = stored(OCR_KEY);
    return v && (OCR_LANG_VALUES as readonly string[]).includes(v) ? v : defaultOcrLang(lang);
  });
  // If the user has not yet chosen an OCR language by hand, follows the language resolved from the system
  useEffect(() => {
    if (!stored(OCR_KEY)) setOcrLangRaw(defaultOcrLang(lang));
  }, [lang]);

  const [ocrQuality, setOcrQualityRaw] = useState<"neural" | "best" | "fast">(() => {
    const v = stored(OCR_QUALITY_KEY);
    return v === "best" || v === "fast" ? v : "neural";
  });
  const [ocrCleanup, setOcrCleanupRaw] = useState<boolean>(() => stored(OCR_CLEANUP_KEY) !== "0");
  // These setters only call a state setter and `store`, so one copy for the provider's lifetime is enough.
  const setSignature = useCallback((s: string | null) => {
    setSignatureRaw(s);
    store(SIG_KEY, s);
  }, []);
  const setOcrLang = useCallback((l: string) => {
    setOcrLangRaw(l);
    store(OCR_KEY, l);
  }, []);
  const setOcrQuality = useCallback((q: "neural" | "best" | "fast") => {
    setOcrQualityRaw(q);
    store(OCR_QUALITY_KEY, q);
  }, []);
  const setOcrCleanup = useCallback((on: boolean) => {
    setOcrCleanupRaw(on);
    store(OCR_CLEANUP_KEY, on ? "1" : "0");
  }, []);
  const setLayout = useCallback((l: Layout) => {
    setLayoutRaw(l);
    store(LAYOUT_KEY, l);
  }, []);
  const setReadMode = useCallback((m: ReadMode) => {
    setReadModeRaw(m);
    store(READMODE_KEY, m);
  }, []);

  return {
    layout,
    setLayout,
    readMode,
    setReadMode,
    signature,
    setSignature,
    ocrLang,
    setOcrLang,
    ocrQuality,
    setOcrQuality,
    ocrCleanup,
    setOcrCleanup,
  };
}

export type Preferences = ReturnType<typeof usePreferences>;
