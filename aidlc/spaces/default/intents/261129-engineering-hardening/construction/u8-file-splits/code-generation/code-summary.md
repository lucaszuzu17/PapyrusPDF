# Code Summary — u8-file-splits (U8)

## Files Created or Modified

The 17 files over 500 lines are split. The largest file is now src/engine/core.ts (530 lines), apart from the three translation files. Full list: source-manifest.json.

| Area | Result | Requirement |
|---|---|---|
| src/shared/i18n.ts | helpers stay; texts in src/shared/i18n/pt.ts, en.ts, es.ts | FR4.1 |
| src/engine/core.ts | `PdfEngine` is the front door (ADR-001); 16 topic modules in src/engine/topics/; shared state in context.ts; helpers in content.ts, encoding.ts, geometry.ts, save-options.ts, engine-types.ts | FR4.1 |
| src/engine/type3.ts, sign.ts, tier1.ts | type3-recovery.ts; sign-shared.ts, sign-verify.ts; redact-patterns.ts, heading-outline.ts, comment-summary.ts (tier1.ts removed, nothing was left in it) | FR4.2 |
| src/main/index.ts | start-up order only; main-state, engine-thread, window, recents, file-call-check, file-channels, html-to-pdf, recovery-channels, print, system-channels | FR4.2 |
| src/renderer/src | features/ (features.ts removed), ribbon/, sidebar/, icons/, print/, state/, page/ | FR4.2 |
| src/renderer/src/styles.css | removed; 11 files in styles/ | FR4.2 |
| test/e2e.mjs, engine-language.test.ts, text-editing.test.ts | test/e2e/ by scenario; second test files and helpers | FR4.1 |
| test/file-size.test.ts | created: 4 tests; no file over 550 lines except the translations | FR4.1, NFR6 |
| engine-actions, ipc-args, test-hook, window-security, engine-language tests | read whole folders instead of one named file (test/source-files.ts) | NFR3 |
| package.json (test lists), biome.jsonc (one reason), docs/ARCHITECTURE.md and pt-BR | modified | NFR9 |

## Proof That Nothing Changed

- **Stylesheet:** built file byte for byte the same (57,662 bytes; compared again by the lead).
- **Translations:** 1,140 keys in each language, same keys and texts.
- **PdfEngine:** the same public methods and number of parameters. Calls between public methods go through `ctx.engine`, so the tracking of rewriting actions still applies.
- **Channels:** the same 34, each registered once; 16 `__E2E_BUILD__` guards before and after; the hook checker is clean.
- **Tests:** the same 195 titles; 91 click-through checks before and after.
- **Safety checks:** 7 throwaway violations in other files were each noticed; no assertion loosened.
- **Old lines with no match in a new file:** imports 126; `export` added 99; `this` to `ctx` 314; other line breaks or repeats 185; other 254, explained by the developer in groups (`private` removed, shared `state.*`, `feat.` prefix dropped, hook dependency lists, three JSX comments, click-through wiring, source reading).

These are the developer's comparisons, except where the lead is named.

## Test Coverage Summary

- Unit-scoped command: 28 of 28 (developer's run).
- Whole suite: 199 tests (195 + 4), 199 pass; run again by the lead with type check, lint, format check, build and hook checker clean.
- Coverage (developer's run): 94.60% lines, 80.64% branches, 92.38% functions (94.48 / 79.85 / 92.15 before).
- Click-through: `npm run e2e:dist` 5 of 5 (developer) and 5 of 5 (lead). `npm run e2e` (developer): 5 of 5 after Steps 7 and 10; 1 failed after Step 11 (a split mistake, fixed) and 5 of 5 on the rerun; 3 failed while hung OCR processes were open; after the pause 1 failed, then 5 of 5 twice.

## Tests Written but Not Executed

- None.

## Deviations from the Plan

- 28 private engine methods left the class (24 became functions, 4 are on `EngineContext`).
- Style cuts are between rules with no blank line, so the built file stays identical; a few rules sit in a neighbouring area's file.
- Hook dependency lists gained refs and stable setters, required by the linter.
- The topic function of `inspectPfx` is `inspectCertificate` (name clash). Short doc comments were added to new files.
- The channel test also requires one file and one mention per channel. test/source-files.ts is an extra helper.
- Two scratch scripts in dist/u8-work/ were written through the shell; no app file was.
- The work was paused by the person during Step 15 and resumed.

## Known Gaps (follow-ups)

- **Paragraph editor sometimes not opened (cause unknown):** seen three times in click-through runs, once before this unit (u7 repair) and twice during it, always the first run after a build. The lead could not reproduce it in 16 scripted runs (8 idle, 8 with 24 busy processes). The developer's guess (a click lost because `onUp` reads `drag` from the render) is not supported: with the window busy, the highlighter check shows `drag` is set when `onUp` runs.
- **From the review (Minor):** core.ts and topics/protection.ts import each other as values; safe today, the comment is added in U9.
- **Coverage hang (not from this unit):** `npm run test:coverage` sometimes hangs in test/ocr-neural.test.ts with the computer busy; seen with the old and the new code; cause unknown.
- Two comments are out of date (src/main/test-hook.ts and main-state.ts). README.md names tier1.ts and CONTRIBUTING.md says the dictionaries are in i18n.ts (U10).
- The reference copy dist/u8-work/ is kept until the person has a commit.
