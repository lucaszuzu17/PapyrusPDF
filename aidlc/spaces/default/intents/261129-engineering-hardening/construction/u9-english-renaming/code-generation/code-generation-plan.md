# Code Generation Plan — u9-english-renaming (U9)

## Summary

- Builds: English comments, test names and internal names everywhere, and "papiro" becomes "papyrus" inside the code; recent files, preferences and the saved signature of version 1.0.2 come along by themselves and nothing is lost; the screens look the same
- Touches: comments in about 118 files of src/, test/ and build/; new src/shared/settings-migration.ts; saved names, internal values, the bridge, test file names and scenario names; CONTRIBUTING and the architecture guide (English and Portuguese)
- Tests: all 199 tests stay (with English titles); 2 new test files with about 16 tests, including an upgrade from 1.0.2; one new click-through check; the click-through tests take over the mouse and keyboard while they run

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U9)
- Requirements: `inception/requirements-analysis/requirements.md` (FR5.1 to FR5.8, NFR2, NFR3, NFR4, NFR6, NFR7, NFR9)
- Design: `inception/domain-design/decisions.md` ADR-003; `components.md` SettingsMigration
- Code knowledge base: `aidlc/spaces/default/codekb/PapyrusPDF/code-quality-assessment.md`, "Portuguese and Legacy Identifiers"
- Current code read for this plan:
  - Saved by 1.0.2: the file `recentes.json` (src/main/recents.ts) and nine `papiro.*` settings in localStorage: signature, layout, readMode, ocrLang, uiLang, theme, ocrQuality, ocrCleanup, stampName. No saved value is in Portuguese (stampName is the person's name): the table of value renames is expected to be empty, to be confirmed while building.
  - The person can delete the saved signature ("setSignature(null)") and clear or shorten the recent files. A fallback to the old name whenever the new one is missing would bring the deleted signature or list back at the next start.
  - Crash-recovery drafts already keep their names (U4); the old profile folder "Papiro PDF" is already copied at first start.
  - Print leftovers of earlier runs are found by their prefix `papiro-print-`; watermarks by the name `PapiroGS`; `PAPIRO_OCR_MODELS` can point to another folder of OCR models.

## Testing Contract

```json
{
  "version": 1,
  "methodology": "custom",
  "source": "team",
  "ordering": "for a bug fix, first write a regression test that fails on the current code, then fix the code and run the test until it passes; for every other change, implement the change first, then write and run that layer's tests together with the whole existing suite.",
  "scope": "bugfix",
  "test_strategy": "standard",
  "project_type": "brownfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    },
    {
      "layer": "team",
      "text": "- **Methodology**: custom\n- **Methodology evidence**: the history is test-after (features shipped first and tests followed in the same release: CHANGELOG \"Tests\" sections for 0.5.1 and 0.6.0). The owner affirmed (Q4) keeping test-after for everyday work and adding failing-test-first for bug fixes, so \"it failed before and passes after\" proves each fix to an owner who does not read code. Two cadences mixed is why the value is `custom`.\n- **Ordering**: for a bug fix, first write a regression test that fails on the current code, then fix the code and run the test until it passes; for every other change, implement the change first, then write and run that layer's tests together with the whole existing suite.\n- **What must stay green** (scope boundary, project rule Q11-B): existing\n  features keep working and every existing test keeps passing; anything new\n  comes with its own tests; every bug fix comes with a regression test for that\n  bug.\n- **Test tools** (inferred): Node's built-in test runner (`node:test` with\n  `node:assert/strict`) running the `.ts` files directly (`npm test`), plus an\n  Electron end-to-end runner (`npm run e2e`, `npm run e2e:dist`).\n- **Coverage** (Q5): line coverage is measured with Node's built-in coverage\n  (`--experimental-test-coverage`) and reported on every pull request. There\n  is no minimum percentage this round; a \"must not go down\" rule may be added\n  later once the first number is known. `c8` is the alternative if the\n  built-in reporter falls short.\n- **End-to-end tests** (Q6): not a pull request gate. They run on demand (a\n  manual run button on the GitHub workflow) and before every release on the\n  packaged build. They can join the pull request checks once they run\n  reliably on GitHub's machines.\n- **Tests in CI** (Q7): every pull request runs the unit and integration tests\n  with the coverage report on `windows-latest` with Node 24. A failing test\n  blocks the merge. If the CPU-heavy OCR tests make the check too slow, they\n  move to their own job **(to confirm)**.\n- **Baseline first**: before the first code change we install dependencies\n  with `npm ci` and record the result of `npm run typecheck` and `npm test`,\n  so \"existing tests keep passing\" has a measured starting point.\n- **Test language** (scope S4): test titles, assertion messages and test file\n  names are in English.\n- **Test quality** (construction guardrails): each new test file covers the\n  happy path and at least two error or edge cases, and no test passes\n  regardless of the implementation."
    }
  ],
  "obligations": {
    "strategy": "standard",
    "strategy_volume": [
      "Five to eight tests per component.",
      "Unit tests plus integration tests for key boundaries.",
      "Add E2E, performance, or security tests when requirements demand them."
    ],
    "scope_floor": [
      "Include a targeted regression for the bug or vulnerability.",
      "Keep the existing test suite green."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "custom",
    "runner_step": "Verify the existing test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Verify the existing test runner/configuration and record the exact unit-scoped command.",
      "Custom ordering - for a bug fix, first write a regression test that fails on the current code, then fix the code and run the test until it passes; for every other change, implement the change first, then write and run that layer's tests together with the whole existing suite.",
      "Implementation and tests - preserve that exact ordering; do not convert it to layer-local TDD.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:85c656b2aa9e9fd1927b7245f34e041c294da4e27148744c244236941f78ff52",
  "contract_sha256": "sha256:d7d0b9f9865c8a4e14a18d40793046f7f7b3fa59a85b427f4e6d3c3b07b47c68"
}
```

## Data-Model Elements

- **Setting mapping** (src/shared/settings-migration.ts): `legacyName`, `newName`, `store` (renderer setting or main file) and value renames. One table; the only place, besides watermark recognition, the old profile folder and the old prefixes, that names the old names.
- **Migration mark**: `papyrus.migrated` in the settings, so each setting is copied once. The recent files need no mark: the new file exists once the list was saved, even when empty.

## Rules for This Unit

- **Behaviour and screens stay the same.** Texts in the pt, en and es dictionaries do not change. Portuguese text inside tests that is data (sample document text, labels clicked on the screen, expected messages) stays; only titles, assertion messages, comments, names and log markers change.
- **Comments are translated, not rewritten:** same facts, same place, plain English; `biome-ignore` reasons keep their meaning. A comment that is out of date is corrected (src/main/test-hook.ts, src/main/main-state.ts), and the import between core.ts and topics/protection.ts gets a comment saying why the circle is safe (U8 review).
- **No file grows past the size check** (550 lines); split or reword instead.
- **After each step:** type check, lint, format check and the whole suite pass before the next one.
- **Helpers this plan allows.** Before any change a copy of src/, test/ (sources only), build/*.ts, docs/*.md, CONTRIBUTING*.md, package.json, biome.jsonc and electron.vite.config.ts goes to `dist/u9-work/before/` (git-ignored, not packaged): the reference and the way back, since nothing is committed. Small Node scripts in `dist/u9-work/` may list what is left to translate, rename whole identifiers and compare before with after; run as `node dist/u9-work/<name>.mjs`. dist/u8-work/ stays untouched.

## Steps

- [x] **Step 1 — Baseline and reference.** Record type check, lint, format check, `npm test` (199) and the built output of `npm run build` (a fingerprint per file). Make the reference copy. (NFR3)
- [x] **Step 2 — Comments.** Translate every comment and JSDoc in src/, test/ and build/ to English. The built output of `npm run build` must equal Step 1 file by file; a difference is explained (a comment the build keeps). (FR5.1)
- [x] **Step 3 — Tests.** English titles, assertion messages, helper and file names: `pacote-a.test.ts` and `protecao.test.ts` get descriptive English names; fixtures become `sample.pdf`, `form.pdf`, `scanned.pdf`, `fonts.pdf` (made by test/fixtures.ts, not in git; old copies left on disk are ignored); click-through scenarios `sample`, `form`, `scanned`, `features`, `tabs`; markers `PASSED` and `FAILED`, in the runner and the scripts together. The same 199 tests, by a list of old and new titles. The workflow and every guide that names a scenario change in the same step. (FR5.2)
- [x] **Step 4 — Internal values.** Compression `none|light|medium|strong`; paper `Letter`; image page size kept as the image's own becomes `image`; watermark colours `gray|red|blue`; stamp ids and their i18n key names in English; worker progress labels, undo step names and log tags in English. Producer, consumer, argument checks and tests together. First confirm for each that no version saved it to disk; a saved one goes through the mapping table instead. (FR5.3)
- [x] **Step 5 — Saved names, tests first for the upgrade.** `test/settings-migration.test.ts` first (failing), then the code:
  - settings `papyrus.*` and the file `recent-files.json`;
  - at start-up, before anything reads them, each setting with the old name and no new one is copied, once (the mark), and the old value stays, so going back to 1.0.2 finds it; main reads `recent-files.json`, and `recentes.json` only when the new file does not exist;
  - while the copy could not be made (storage not writable), reads fall back to the old name;
  - what the person deletes stays deleted: deleting the signature also deletes the old copy, and clearing the recent files or removing one does the same in `recentes.json`. This goes one step past ADR-003 ("legacy values are never deleted" is about the migration): a signature the person deleted must not come back or stay on the disk;
  - a damaged `recentes.json` gives an empty list, as today, and is not overwritten. (FR5.5, NFR4, ADR-003)
- [x] **Step 6 — "papiro" to "papyrus".** The bridge (`window.papyrus`), identifiers and types, the test variables `PAPYRUS_E2E*`, temporary-file prefixes, the drag type, names the app writes inside PDFs (`PapyrusF`, `PapyrusGS`, `PapyrusGR`, `PapyrusIm`, `PapyrusS`, `PapyrusO`). Kept on purpose: `appId` and package name (FR5.8); the old profile folder "Papiro PDF"; `PAPIRO_OCR_MODELS` still read after `PAPYRUS_OCR_MODELS`; print leftovers with the old prefix still cleaned; the build checker looks for the old and the new hook names, and the old variables no longer start the hook. (FR5.4, FR5.8)
- [x] **Step 7 — Watermarks and placeholders.** Watermark removal recognises `PapiroGS` and `PapyrusGS`; proved with a PDF watermarked with the old names. `{date}`, `{file}` and `{type}` work beside `{data}`, `{arquivo}` and `{tipo}` (case as today). A document name that contains a placeholder gives the same result as today for the old placeholders. (FR5.6, FR5.7)
- [x] **Step 8 — Click-through check.** In the features scenario: settings saved with the 1.0.2 names (theme, layout, signature) are in effect after a restart of the window's page, and a signature deleted afterwards does not come back after another one. Run `npm run e2e`. (FR5.5)
- [x] **Step 9 — Guard.** `test/english-names.test.ts`: no "papiro" in src/, test/ or build/ outside a short list of allowed lines, each with its reason; no Portuguese words or accents in comments, test titles or file names; `appId` and the package name unchanged; the check notices a planted example of each. (FR5.1, FR5.2, FR5.4, FR5.8)
- [x] **Step 10 — Compare with the reference.** List every changed line of code that is not a comment or a plain rename and explain each group; the three dictionaries hold the same texts (key names may differ only for the stamps). (NFR3)
- [x] **Step 11 — Guides.** docs/ARCHITECTURE.md, docs/RELEASING.md and CONTRIBUTING.md with their Portuguese versions: names, scenarios, the migration, and the dictionaries' new place. (NFR9)
- [x] **Step 12 — Run everything.** Lint, format check, type check, unit-scoped command, whole suite, coverage (once, with a time limit of 5 minutes: it sometimes hangs in the OCR test), build, hook checker, `npm run e2e`, `npm run dist:e2e`, `npm run e2e:dist`; record every result. Never publish anything. (NFR3, NFR6)

## Files

| File | Action |
|---|---|
| src/shared/settings-migration.ts | create |
| src/main/recents.ts, src/renderer/src/state/storage.ts and the hooks and features that read settings | modify |
| every file of src/, test/ and build/ with a Portuguese comment, name or "papiro" | modify |
| test/pacote-a.test.ts, test/protecao.test.ts | rename |
| test/settings-migration.test.ts, test/english-names.test.ts | create |
| test/fixtures.ts, test/run-e2e.mjs, test/e2e.mjs, test/e2e/*.mjs | modify |
| package.json (test lists), electron.vite.config.ts, biome.jsonc, .github/workflows (only where a name they use changed) | modify |
| docs/ARCHITECTURE*.md, docs/RELEASING*.md, CONTRIBUTING*.md | modify |

## Boundaries

- No text on the screens changes. Text hints that name `{data}` and `{arquivo}` stay; showing the English placeholders in the English hint is a follow-up.
- README.md, CHANGELOG.md, .gitignore, .gitattributes and the images in docs/ are the person's files and stay (U10 handles README).
- `appId`, the package name and the installer stay (FR5.8). Crash-recovery draft names stay (U4).
- No network access is added; nothing is committed, published, tagged or pushed.

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR5.1 | 2, 9 |
| FR5.2 | 3, 9 |
| FR5.3 | 4 |
| FR5.4 | 6, 9 |
| FR5.5 | 5, 8 |
| FR5.6 | 7 |
| FR5.7 | 7 |
| FR5.8 | 6, 9 |
| NFR3, NFR4, NFR6, NFR7 | 1, 5, 10, 12 |
| NFR9 | 11 |
