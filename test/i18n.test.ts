// Internationalisation tests (pt, en, es + automatic detection of the system language).
// node --test test/i18n.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DICTS,
  defaultOcrLang,
  formatBytes,
  formatDecimal,
  localeTag,
  resolveLang,
  translate,
  type I18nKey,
  type UiLang,
} from "../src/shared/i18n.ts";
import { passwordStrength } from "../src/renderer/src/password.ts";

test("resolveLang follows the system language in auto mode and respects a manual choice", () => {
  assert.equal(resolveLang("auto", "pt-BR"), "pt");
  assert.equal(resolveLang("auto", "pt-PT"), "pt");
  assert.equal(resolveLang("auto", "es-ES"), "es");
  assert.equal(resolveLang("auto", "es-MX"), "es");
  assert.equal(resolveLang("auto", "es-419"), "es");
  assert.equal(resolveLang("auto", "en-US"), "en");
  assert.equal(resolveLang("auto", "en-GB"), "en");
  assert.equal(resolveLang("auto", "fr-FR"), "en"); // default fallback → English
  assert.equal(resolveLang("auto", ""), "en");
  assert.equal(resolveLang(undefined, "es-AR"), "es");

  // manual override ignores the system language
  assert.equal(resolveLang("en", "pt-BR"), "en");
  assert.equal(resolveLang("es", "en-US"), "es");
  assert.equal(resolveLang("pt", "es-ES"), "pt");
});

test("localeTag, defaultOcrLang and number formatting respect the language", () => {
  assert.equal(localeTag("pt"), "pt-BR");
  assert.equal(localeTag("en"), "en-US");
  assert.equal(localeTag("es"), "es-ES");

  assert.equal(defaultOcrLang("pt"), "por");
  assert.equal(defaultOcrLang("en"), "eng");
  assert.equal(defaultOcrLang("es"), "spa");

  assert.equal(formatDecimal(1.5, 2, "pt"), "1,50");
  assert.equal(formatDecimal(1.5, 2, "es"), "1,50");
  assert.equal(formatDecimal(1.5, 2, "en"), "1.50");

  assert.equal(formatBytes(2 * 1048576, "en"), "2.0 MB");
  assert.equal(formatBytes(2 * 1048576, "pt"), "2,0 MB");
});

test("the pt, en and es dictionaries have exactly the same keys, none empty, and interpolation works", () => {
  const ptKeys = Object.keys(DICTS.pt).sort();
  for (const lang of ["pt", "en", "es"] as UiLang[]) {
    const keys = Object.keys(DICTS[lang]).sort();
    assert.deepEqual(keys, ptKeys, `different keys in ${lang}`);
    for (const k of ptKeys as I18nKey[]) {
      const val = DICTS[lang][k];
      assert.ok(typeof val === "string" && val.trim().length > 0, `empty key: ${lang}.${k}`);
    }
  }

  // interpolation replaces variables and preserves literal PDF placeholders ({p}, {n}, etc.)
  assert.equal(translate("en", "app.scannedSome", { n: 3 }), "3 page(s) appear to be scanned.");
  assert.equal(translate("es", "app.scannedSome", { n: 3 }), "3 página(s) parecen escaneadas.");
  assert.equal(translate("pt", "app.scannedSome", { n: 3 }), "3 página(s) parecem escaneadas.");
  assert.match(translate("en", "feat.hfTokens"), /\{p\}.*\{total\}/);
});

test("passwordStrength translates labels and tips to pt, en and es", () => {
  assert.equal(passwordStrength("123456", "pt").label, "Muito fraca");
  assert.equal(passwordStrength("123456", "en").label, "Very weak");
  assert.equal(passwordStrength("123456", "es").label, "Muy débil");
});

test("recovery, OCR cancellation, signature trust, and batch warning keys interpolate in pt, en and es", () => {
  for (const lang of ["pt", "en", "es"] as UiLang[]) {
    assert.ok(translate(lang, "recovery.skippedTooLarge", { name: "big.pdf" }).includes("big.pdf"), lang);
    assert.ok(translate(lang, "recovery.saveFailed", { name: "big.pdf" }).includes("big.pdf"), lang);
    assert.ok(translate(lang, "feat.batchSignedBroken", { n: 2 }).includes("2"), lang);
    assert.ok(translate(lang, "ocr.cancel").length > 0, lang);
    assert.ok(translate(lang, "ocr.cancelled").length > 0, lang);
    assert.ok(translate(lang, "feat.verifyTrustNote").length > 0, lang);
    assert.ok(translate(lang, "feat.verifyExpired").length > 0, lang);
  }
});
