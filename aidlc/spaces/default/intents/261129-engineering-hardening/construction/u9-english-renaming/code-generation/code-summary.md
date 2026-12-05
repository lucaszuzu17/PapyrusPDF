# Code Summary — u9-english-renaming (U9)

## Files Created or Modified

Full list: source-manifest.json.

| File or area | Action | Requirement |
|---|---|---|
| src/, test/, build/ | comments and JSDoc in English | FR5.1 |
| test/ | 82 of 199 titles in English; `pacote-a.test.ts` is now `fonts-and-conversion.test.ts`, `protecao.test.ts` is now `watermark-and-protection.test.ts`; fixtures and scenarios `sample`, `form`, `scanned`, `features`, `tabs`; markers `PASSED` and `FAILED` | FR5.2 |
| engine, worker, renderer | internal values in English (compression, paper, image page, colours, stamp ids, undo-step and progress names, log tags) | FR5.3 |
| src/shared/settings-migration.ts | created: one table of old and new names; copies each setting once | FR5.5 |
| src/main/recents-store.ts | created: the recent files on disk, without Electron so tests can load it | FR5.5 |
| src/renderer/src/state/storage.ts, main.tsx, src/main/recents.ts | use the migration | FR5.5 |
| src/ | "papiro" to "papyrus": `window.papyrus`, `PAPYRUS_E2E*`, prefixes, names written in PDFs | FR5.4 |
| src/engine/watermarks.ts, topics/decorate.ts, topics/annotations.ts | old and new watermark names; `{date}`, `{file}`, `{type}` beside the old placeholders | FR5.6, FR5.7 |
| test/settings-migration.test.ts (11), test/english-names.test.ts (6) | created | NFR7 |
| test/e2e/features-case.mjs | a check that settings saved by 1.0.2 are in effect after a restart, and a deleted signature stays deleted | FR5.5 |
| docs/ARCHITECTURE, docs/RELEASING, CONTRIBUTING (English and Portuguese) | modified | NFR9 |

## Failing First

- The migration tests failed before the modules existed; with a plain rename and no migration, 9 of 11 failed (settings and signature lost, a deleted signature back, and others); 11 of 11 after.

## Key Decisions

- **What the person deletes stays deleted** (one step past ADR-003): deleting the signature deletes its old copy, and clearing the recent files or removing one does the same in `recentes.json`. (Entries the 12-file limit drops stay there, never read. A setting changed in 1.0.2 after going back is not copied again.) Otherwise a deleted signature would come back at the next start.
- Old values otherwise stay, so going back to 1.0.2 finds them.
- The migration mark lists which settings were copied, so one that could not be copied is tried again.
- No internal value was ever saved by 1.0.2, so no saved value is renamed.

## Old Names Kept, and Why

- `appId` and package name (FR5.8); profile folder "Papiro PDF" (first-start copy); `papiro.*` and `recentes.json` (migration); `PAPIRO_OCR_MODELS` (still read); `papiro-print-` (leftovers still cleaned); `PapiroGS` (recognition); `PAPIRO_E2E` (a sign in the build checker); `{data}`, `{arquivo}`, `{tipo}`; `Imagem N` inside exported .docx files (document content).

## Comparisons (developer's)

- Comments only: with comments taken out, all 7 built files equal the baseline.
- Dictionaries: 1,140 keys each, same texts; only the 10 stamp keys renamed.
- Placeholders: 40 old cases equal. Watermarks: a PDF watermarked by the old code loses its mark.
- Code lines that are not a comment or a plain rename are listed in groups and explained.

## Test Coverage Summary

- Unit-scoped command: 17 of 17 (developer). Whole suite: 220 tests (199 + 17 + 4 in existing files), 220 pass; run again by the lead with type check, lint, format check, build and hook checker clean.
- Coverage (developer's run): 94.66% lines, 81.03% branches, 92.53% functions.
- Click-through: `npm run e2e` 5 of 5, then 4 of 5 (the new check sent Ctrl+O before the page listened; fixed, 3 of 3), then 5 of 5; `npm run e2e:dist` 5 of 5 (developer) and 5 of 5 (lead).

## Tests Written but Not Executed

- None. The upgrade was not tried with a real 1.0.2 profile; the tests use the names and values 1.0.2 writes.

## Deviations from the Plan

- Extra file src/main/recents-store.ts.
- biome.jsonc and the workflows needed no change.
- A `sed -i` was used on a scratch helper in dist/u9-work/; no project file was changed through the shell.
- The e2e fixture title and unused OCR language names changed along with the listed values.

## Known Gaps (follow-ups)

- Fixed texts outside the dictionaries: aria-label "Acesso rápido" (src/renderer/src/TitleBar.tsx); paper labels in src/shared/print-types.ts.
- A document name with `$$` or `$&` is read as a pattern in header and footer (as before).
- The English hint does not show `{date}` and `{file}`.
- CONTRIBUTING says lint and format come "once they exist" (U10).
