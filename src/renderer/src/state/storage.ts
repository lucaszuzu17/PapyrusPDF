import { createSettings } from "../../../shared/settings-migration.ts";

// The saved settings. Their names in earlier versions are in src/shared/settings-migration.ts only.
export const SIG_KEY = "papyrus.signature";
export const LAYOUT_KEY = "papyrus.layout";
export const READMODE_KEY = "papyrus.readMode";
export const OCR_KEY = "papyrus.ocrLang";
export const OCR_QUALITY_KEY = "papyrus.ocrQuality";
export const OCR_CLEANUP_KEY = "papyrus.ocrCleanup";
export const LANG_KEY = "papyrus.uiLang";
export const THEME_KEY = "papyrus.theme";
export const STAMP_NAME_KEY = "papyrus.stampName";

const settings = createSettings(() => localStorage);
export const migrateSettings = settings.migrate;
export const stored = settings.read;
export const store = settings.write;
