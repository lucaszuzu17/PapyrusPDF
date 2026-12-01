# Code Generation Plan — u7-print-and-localised-text (U7)

## Summary

- Builds: print jobs that mix upright and sideways pages no longer cut pages off (in a mixed job, sideways pages are turned a quarter on the same paper, so they look sideways if you print to a PDF file); and every engine message, plus the text the app writes into documents, in the language chosen in the app (Portuguese, English or Spanish)
- Touches: new src/main/print-layout.ts; src/main/index.ts, engine-worker.ts, markdown.ts; src/engine/core.ts, sign.ts, tier1.ts, tables.ts, forms.ts, ocr-node.ts, ocr-paddle.ts; src/shared/i18n.ts, engine-actions.ts, print-types.ts; test/e2e.mjs, package.json, architecture guide (English and Portuguese)
- Tests: 2 new test files with about 18 tests, each bug's regression test written first; one new click-through check for a mixed print job (`npm run e2e` takes over the mouse and keyboard while it runs)

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U7)
- Requirements: `inception/requirements-analysis/requirements.md` (FR6.7, FR6.10, NFR2, NFR3, NFR6, NFR7, NFR9)
- Design: `inception/domain-design/components.md` (MainProcess, SharedPrintMath, MarkdownConverter, SharedI18n), `decisions.md` ADR-009
- Code knowledge base: `aidlc/spaces/default/codekb/PapyrusPDF/code-quality-assessment.md` R7, R10
- Current code read for this plan:
  - `buildPrintHtml` (src/main/index.ts) writes one `@page` size, taken from the first sheet, but in the "scale" and "poster" modes sizes each sheet from its own page. The print call has one paper size and one orientation for the whole job.
  - The N-up and booklet modes already use one paper for every sheet. The quick path used by the click-through tests turns wide pages by 90 degrees in the engine.
  - About 30 engine errors, the copy labels, the signature seal, the verification notes, the comment summaries, the CSV page separator, the redaction type names, default field names and options, default layer and bookmark names, and dates are Portuguese only. `INCREMENTAL_SAVE_FAILED` is English only.
  - The main process already knows the selected language (`curLang()`, updated by `set-lang`); the worker and the engine do not.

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

- **Job paper** (src/main/print-layout.ts): the one physical paper of a print job: `w`, `h` in millimetres and `landscape`.
- **Engine language** (`UiLang`): `pt`, `en` or `es`; sent with every worker message and kept on each `PdfEngine`. Default `pt` when nothing sets it, so code that uses the engine directly (the tests) behaves as today.

## Steps

- [x] **Step 1 — Verify the runner.** Confirm the new test files run with `node --test` and record the unit-scoped command. Record the result of `npm test` and `npm run typecheck` on the unchanged code (166 tests).
- [x] **Step 2 — Move the print layout, no change in behaviour.** Move `buildPrintHtml` unchanged from src/main/index.ts to the new src/main/print-layout.ts (no Electron import), so a test can call it. (FR6.7)
- [x] **Step 3 — R7 regression tests first (failing).** `test/print-layout.test.ts`: in "scale" and in "poster" mode, for portrait then landscape pages, for landscape then portrait, and for "paper by PDF page size" with A4 and A3 pages, every sheet must be exactly the size of the one `@page`. Fails today, because a sheet is larger than its page and gets cut. Record the failure. (FR6.7)
- [x] **Step 4 — R7 fix.**
  - When every sheet has the same paper and orientation, the output stays exactly as today (checked against the moved code's output before the fix).
  - In a mixed job the job paper is portrait. Each sheet keeps its own layout (scale, centring, poster tiles computed from its own orientation) and a sheet with the other orientation is turned 90 degrees clockwise onto the job paper, the same direction as the quick print path.
  - With "paper by PDF page size" and different sizes, the job paper is large enough for the largest sheet, so nothing is cut; smaller pages are placed on it.
  - N-up and booklet stay as they are. The values passed to the print call come from the job paper, and the print dialog's preview is unchanged.
  - Why turned sheets and not one `@page` per sheet: the print call takes one paper and orientation for the whole job, and how each printer driver treats changing sizes cannot be checked here; a turned sheet gives the same paper on every printer. (FR6.7)
- [x] **Step 5 — R10 regression tests first (failing).** `test/engine-language.test.ts`, for each of pt, en and es: a wrong password message; a copy label; a comment summary heading with its date; and a guard that no `throw new Error` in src/engine or the worker carries fixed user-facing text. Record the failures. (FR6.10)
- [x] **Step 6 — Language to the engine.** The main process adds `lang: curLang()` to every worker message. The worker validates it (an unknown value means `pt`) and sets it on the tab's engine before each call, so a language change applies to the next action on open documents (ADR-009). Engines made inside the engine and by batch processing get the same language. The setter is listed in `EXCLUDED_ENGINE_METHODS`, so the renderer cannot call it. (FR6.10)
- [x] **Step 7 — Messages.** New `engine.*` keys in src/shared/i18n.ts (pt, en, es) for every engine, signature, OCR and batch error the person can see, including `INCREMENTAL_SAVE_FAILED`, plus the signature verification notes. The Portuguese text stays as it is today. Errors from MuPDF itself stay as they are. Developer-only errors (a missing action, an unknown rewriting action, a bad draft) stay in English. (FR6.10)
- [x] **Step 8 — Text written into documents.** Copy label and watermark, signature seal, comment summary (Markdown, CSV and PDF: title, totals, page headings, kinds, column names), CSV page separator, redaction type names (also through `{tipo}`), default field names and combo options, "Layer 1", "(untitled)", "(no name)", "current document" in compare, and the `{data}` date, all through i18n and `localeTag`. Placeholders `{data}`, `{arquivo}` and `{tipo}` keep working. The `;` between CSV columns stays. The English date and time contains a narrow no-break space the seal's font cannot show: it becomes a plain space, with a test. (FR6.10)
- [x] **Step 9 — Markdown.** `markdownToHtml` takes the language: the page's `lang` attribute and default title follow it; a test per language. (FR6.10)
- [x] **Step 10 — Click-through check.** In `recursos`, whose document mixes upright and sideways pages, print through the full print options into a PDF and expect one sheet per page and no extra sheet. Run `npm run e2e`, then `npm run dist:e2e` and `npm run e2e:dist`. Never publish anything. (FR6.7, NFR3)
- [x] **Step 11 — Guide.** Update the print and language parts of docs/ARCHITECTURE.md and its Portuguese version. (NFR9)
- [x] **Step 12 — Wire the tests and run everything.** Add both test files to `test` and `test:coverage`; run lint, format check, type check, the unit-scoped command, the whole suite, coverage, build and the hook checker; record every result. (NFR3, NFR6, NFR7)

## Files

| File | Action |
|---|---|
| src/main/print-layout.ts | create |
| src/main/index.ts, src/main/engine-worker.ts, src/main/markdown.ts | modify |
| src/engine/core.ts, sign.ts, tier1.ts, tables.ts, forms.ts, ocr-node.ts, ocr-paddle.ts | modify |
| src/shared/i18n.ts, src/shared/engine-actions.ts | modify |
| src/shared/print-types.ts | modify only if the job paper belongs with the print maths |
| test/print-layout.test.ts, test/engine-language.test.ts | create |
| test/e2e.mjs, package.json | modify |
| docs/ARCHITECTURE.md, docs/ARCHITECTURE.pt-BR.md | modify |

## Boundaries

- No new screen languages. Text already written into documents is not changed.
- Printing is proved by the page layout and by printing into a PDF; no real printer is used here. One print of a mixed document on your own printer is left for you.
- The proofing language of exported Word files stays Portuguese; it is not in the requirement and is listed as a follow-up.
- No network access is added; nothing is published, tagged or pushed.

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR6.7 | 2, 3, 4, 10 |
| FR6.10 | 5, 6, 7, 8, 9 |
| NFR3, NFR6, NFR7 | 1, 10, 12 |
| NFR9 | 11 |
