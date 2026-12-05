# Code Generation Plan — u8-file-splits (U8)

## Summary

- Builds: the 17 source files that are over 500 lines (the largest has 3,828) become smaller, clearly named files; the app looks and works exactly as before, and a new automatic check keeps files from growing that large again
- Touches: src/shared/i18n.ts; src/engine/core.ts, type3.ts, sign.ts, tier1.ts; src/main/index.ts; src/renderer/src/features.ts, state.tsx, PageView.tsx, Ribbon.tsx, PrintDialog.tsx, icons.tsx, Sidebar.tsx, styles.css; test/e2e.mjs, engine-language.test.ts, text-editing.test.ts; the imports of every file that uses them; the tests that read source files by name; package.json, the architecture guide (English and Portuguese)
- Tests: all 195 tests stay the same and must pass after every file; 1 new test file with about 4 tests; before-and-after comparisons of the styles, the translations and the engine; the five click-through tests (they take over the mouse and keyboard while they run)

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U8)
- Requirements: `inception/requirements-analysis/requirements.md` (FR4.1, FR4.2, NFR3, NFR6, NFR7, NFR9)
- Design: `inception/domain-design/decisions.md` ADR-001 (the engine keeps one class; topic modules behind it), `components.md`
- Code knowledge base: `aidlc/spaces/default/codekb/PapyrusPDF/code-quality-assessment.md` "Large Files", `code-structure.md` "Split Candidates"
- Current code read for this plan:
  - The scan listed 11 large files. The formatting pass (U3) and the fixes (U4–U7) made six more: Ribbon.tsx (1,008 lines), icons.tsx (632), engine-language.test.ts (580), text-editing.test.ts (572), Sidebar.tsx (545) and tier1.ts (525). FR4.1 covers every file, so they are split too.
  - `PdfEngine` wraps its own methods when it is created (`trackRewritingActions`), so an inner call such as `this.reorderPages()` passes through the wrapper. The split must keep inner calls going the same way.
  - src/main/index.ts runs in a strict order: the profile folder is set (or the old profile copied) before the single-instance lock, and the lock before the engine thread. The order in which modules load must not change that.
  - Five tests read source files by name to prove safety rules (engine-actions, ipc-args, test-hook, window-security, engine-language). After a split, a check that still reads only the old file would pass without looking at the moved code.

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

## Rules for Every Split

- **Move, do not rewrite.** Code moves word for word, comments included (Portuguese comments stay; U9 translates them). Only what a move forces may change: imports, exports, and how moved code reaches shared state (`this.doc` becomes `ctx.doc`, a closure variable becomes a parameter or a hook's result). No clean-up, no renaming, no reordering of statements, no bug fixing: a bug found on the way is written down, not fixed.
- **Size.** Each new file aims for at most 500 lines. The automatic check fails above 550, so "about 500" is one number and a small later fix does not force a split.
- **Names and imports.** `kebab-case.ts`, React components `PascalCase.tsx`, imports with the file extension, no barrel files (a file that only re-exports). Two exceptions: src/engine/core.ts stays the engine's front door (ADR-001) and keeps every export it has, and src/shared/i18n.ts keeps every export it has. For every other file the importers are updated to the new place.
- **Saved and public names stay.** Saved settings, file names, channels, engine action names, placeholders and CSS classes are unchanged.
- **After each split file:** type check, lint, format check and the whole suite must pass before the next one starts. If a split cannot be made without changing behaviour, stop there, leave that file whole and report it.
- **Helpers this plan allows.** Before any change, a copy of `src/` and `test/*.ts`, `test/*.mjs` goes to `dist/u8-work/before/` (git-ignored, not packaged). It is the reference for the comparisons and the way back, since nothing is committed. Small Node scripts in `dist/u8-work/` may move line ranges between files word for word and compare before with after. They are run as `node dist/u8-work/<name>.mjs`. Nothing in `dist/u8-work/` is part of the app; `npm run format` (which rewrites only layout) may be run on the moved files.

## Steps

- [x] **Step 1 — Baseline and reference.** Record `npm run typecheck`, `npm test` (195), lint and format check on the unchanged code. Make the reference copy. Record: every method of `PdfEngine` with its number of parameters, the exports of every file to be split, a fingerprint of each language's translations, and the built stylesheet of `npm run build`. (NFR3)
- [x] **Step 2 — Translations.** src/shared/i18n.ts keeps the helpers, `DICTS` and `translate`; the texts go to src/shared/i18n/pt.ts, en.ts and es.ts. Every key and text equal to the reference. (FR4.1)
- [x] **Step 3 — Styles.** styles.css becomes files by area in src/renderer/src/styles/, imported by main.tsx in today's order. The built stylesheet must be byte for byte the same as in Step 1. The reason in biome.jsonc that names styles.css is updated. (FR4.2)
- [x] **Step 4 — Safety checks that read source files.** Before moving the code they guard, the five tests that read files by name read the whole folder (`src/main/`, `src/engine/` with subfolders, the click-through files). Each is proved to still notice a violation in a file other than the old one. No rule is loosened and no assertion removed. (NFR3, NFR7)
- [x] **Step 5 — Small engine files.** type3.ts into inspection/repair and recovery; sign.ts into signing, verification and shared helpers; tier1.ts into patterns, heading outline and comment summaries. (FR4.2)
- [x] **Step 6 — The engine.** core.ts keeps the `PdfEngine` class with the same public methods, parameters and behaviour; each method passes the call to a topic module in src/engine/topics/ (document and save, protection, optimise, render and text, annotations and redaction, attachments/layers/links/outline, pages, page formats and labels, text editing, fonts for editing, decorate, export, print, OCR layer, forms and signatures). Shared state goes to one internal context object; page-content, encoding and geometry helpers get their own files. Calls from one engine method to another that today pass through the wrapper of `trackRewritingActions` still do. Method list and parameters equal to Step 1. (FR4.1, ADR-001)
- [x] **Step 7 — Main process.** index.ts keeps the start-up order; window, engine thread, recents, file channels, recovery, HTML to PDF and print move to their own files in src/main/. Every channel stays registered once and no test-only path loses its `__E2E_BUILD__` guard (checked with `node build/check-no-test-hook.ts` after `npm run build`). Run `npm run e2e`. (FR4.2)
- [x] **Step 8 — Commands, ribbon, side panel, icons, print dialog.** features.ts by command group; Ribbon.tsx with its command tables by tab; Sidebar.tsx one file per panel; icons.tsx with the drawings by group; PrintDialog.tsx into options and preview. (FR4.2)
- [x] **Step 9 — App state.** state.tsx keeps `AppProvider`, `useApp` and the types' public names; groups of state and actions (preferences, tabs and documents, dialogs, file actions, printing, OCR and search, recovery) become hooks in src/renderer/src/state/. The order in which effects run stays as it is today, and the context value has the same fields. (FR4.2)
- [x] **Step 10 — Page view.** PageView.tsx into rendering, text selection, pointer tools, inline editor, form widgets and geometry helpers. The stroke kept for a busy window (the latest fix) keeps its tests passing. Run `npm run e2e`. (FR4.2)
- [x] **Step 11 — Test files.** e2e.mjs keeps the entry point and goes to test/e2e/ by scenario (same order, same checks, same names); engine-language.test.ts and text-editing.test.ts into two files each, with shared helpers in their own file. Same tests, same names: 195 before and after. The `test` and `test:coverage` lists are updated together. (FR4.1)
- [x] **Step 12 — Size check.** `test/file-size.test.ts` (about 4): no file under src/ or test/ is over 550 lines except the three translation files; the check finds the files it must look at; it reports a long file and names it; the exception does not cover other files in the translations folder. (FR4.1, NFR6, NFR7)
- [x] **Step 13 — Compare with the reference.** A script lists every line of the old files that no new file has, and the developer explains each group of them (imports, exports, `this` to `ctx`); repeat the Step 1 records and compare. (FR4.2, NFR3)
- [x] **Step 14 — Guide.** Update the file map and paths in docs/ARCHITECTURE.md and its Portuguese version. (NFR9)
- [x] **Step 15 — Run everything.** Lint, format check, type check, unit-scoped command, whole suite, coverage, build, hook checker, `npm run e2e`, `npm run dist:e2e`, `npm run e2e:dist`; record every result. Never publish anything. (NFR3, NFR6)

## Files

| File | Action |
|---|---|
| src/shared/i18n.ts; src/shared/i18n/*.ts | modify; create |
| src/renderer/src/styles.css; src/renderer/src/styles/*.css; main.tsx; biome.jsonc | remove; create; modify |
| src/engine/core.ts; src/engine/topics/*.ts; content, encoding and geometry helpers | modify; create |
| src/engine/type3.ts, sign.ts, tier1.ts and the new files beside them | modify; create |
| src/main/index.ts and the new files beside it | modify; create |
| src/renderer/src/features.ts, Ribbon.tsx, Sidebar.tsx, icons.tsx, PrintDialog.tsx, state.tsx, PageView.tsx and their new folders | modify or remove; create |
| every file that imports a moved name | modify (imports only) |
| test/e2e.mjs; test/e2e/*.mjs; test/run-e2e.mjs only if the entry point needs it | modify; create |
| test/engine-language*.test.ts, test/text-editing*.test.ts and their helpers | modify; create |
| test/engine-actions.test.ts, ipc-args.test.ts, test-hook.test.ts, window-security.test.ts | modify (source reading and imports only) |
| test/file-size.test.ts; package.json | create; modify |
| docs/ARCHITECTURE.md, docs/ARCHITECTURE.pt-BR.md | modify |

## Boundaries

- No behaviour change, no new feature, no renaming (U9), no comment translation (U9), no README or CHANGELOG change (U10).
- Files under 500 lines are not split; build/ is not in the requirement.
- No network access is added; nothing is committed, published, tagged or pushed.

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR4.1 | 2, 6, 11, 12 |
| FR4.2 | 3, 5, 7, 8, 9, 10, 13 |
| NFR3, NFR6, NFR7 | 1, 4, 12, 13, 15 |
| NFR9 | 14 |
