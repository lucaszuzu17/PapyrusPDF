# Code Generation Plan — u10-docs-refresh (U10)

## Summary

- Builds: every document says what the finished code does: README, contributing, architecture, release and security guides, in English and Portuguese; a newcomer's set-up is tried from a clean copy of the project
- Touches: README.md (the development and architecture parts in both languages), CONTRIBUTING, docs/ARCHITECTURE, docs/RELEASING, SECURITY (only if outdated), their Portuguese versions, pull request template if outdated, test/docs.test.ts
- Tests: about 3 new checks in test/docs.test.ts; the whole suite; the steps of the contributing guide run from a clean copy

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U10)
- Requirements: `inception/requirements-analysis/requirements.md` (FR1.1, FR1.2, FR1.3, FR1.4, FR1.9, NFR9; acceptance D1)
- The finished code, package.json, the workflows, and the code summaries of U4 to U9 with their follow-ups
- Outdated today, found while planning (the list is a start, not the limit):
  - README.md: `npm run e2e:dist` is said to use `dist\win-unpacked` (it uses the test build in `dist-test`); the script table lacks lint, format, format:check and the test build; the architecture tree names tier1.ts, window.papiro, the old i18n and main layout and "80 automated Node tests"; tips that a save breaks signatures, if any
  - CONTRIBUTING: the style tools are described as still to come; "some OCR tests take minutes" does not match today's times; a mouse moved over a test window can fail a click-through run; the size and English-name checks are only partly mentioned
  - docs/ARCHITECTURE: "as of version 1.0.2"; the "Known gaps" row says every save breaks signatures (done in U5); saving flow without the signed case; drafts for every tab; print, worker and folder texts to be checked against the code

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

## Steps

- [x] **Step 1 — Baseline.** Run and record `npm test` (220) and `node --test test/docs.test.ts`.
- [x] **Step 2 — README.** The development and architecture parts, in both languages: commands equal to package.json, the test build, the tree by folder (with fewer file names, so it does not go stale) and no fixed number of tests. README.md is the person's file: only what is wrong or missing in those parts changes; the rest (presentation, features, screenshots, installation) stays. A feature statement that U4 to U9 made wrong (signed PDFs, passwords, batch) is corrected, and nothing is advertised that does not exist. (FR1.4)
- [x] **Step 3 — CONTRIBUTING**, English and Portuguese: style tools as they are today, the checks that fail a change (size, English names, documents, engine actions), today's test times, the advice about the mouse during click-through runs, and what to do when coverage hangs in the OCR test. (FR1.1, FR1.9)
- [x] **Step 4 — Architecture guide**, English and Portuguese: every statement checked against the code; signed saves (ADR-006), recovery drafts for every tab (ADR-007), batch names, warnings before actions that break signatures; "Known gaps" with the gaps that are real today, taken from the code summaries. (FR1.2, FR1.9)
- [x] **Step 5 — Release and security guides and templates**, English and Portuguese: steps and names checked; changed only where wrong. (FR1.3, FR1.9)
- [x] **Step 6 — Checks** in test/docs.test.ts: every source file, test file and folder a document names exists (globs and `<placeholders>` aside); every script in the README and CONTRIBUTING tables exists, and every package.json script a contributor runs is in the CONTRIBUTING table; the two language versions have the same subsections (`###`) and the same command table. The excuse for style-tools scripts "still to come" is removed, so those scripts are checked like any other. Each new check is proved to notice a planted problem. (FR1.4, FR1.9)
- [x] **Step 7 — Newcomer's set-up (D1).** Copy what git would give a newcomer (tracked and new files that are not ignored, without aidlc/ and .claude/) to `dist/u10-work/onboarding/` with a Node script, and run the steps of CONTRIBUTING there: `npm ci`, typecheck, test, lint, format check, build. `npm run dev` is not run: it would open the app on the person's own profile; the person tries it once. Any step that is missing in the guide is added. Afterwards the copy's `node_modules` and outputs may be deleted (only inside that folder). (FR1.1)
- [x] **Step 8 — Run everything.** Lint, format check, type check, the unit-scoped command, whole suite, build, hook checker; record every result. Never publish anything. (NFR9)

## Files

| File | Action |
|---|---|
| README.md | modify (development and architecture parts; statements made wrong by this work) |
| CONTRIBUTING.md, CONTRIBUTING.pt-BR.md | modify |
| docs/ARCHITECTURE.md, docs/ARCHITECTURE.pt-BR.md | modify |
| docs/RELEASING.md, docs/RELEASING.pt-BR.md | modify only where wrong |
| SECURITY.md, SECURITY.pt-BR.md, .github templates | modify only where wrong |
| test/docs.test.ts | modify |

## Boundaries

- Documents and their check only; no app code changes. CHANGELOG.md is written at the release (release checklist) and stays.
- No network access is added; nothing is committed, published, tagged or pushed.

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR1.1 | 3, 7 |
| FR1.2 | 4 |
| FR1.3 | 5 |
| FR1.4 | 2, 6 |
| FR1.9 | 3, 4, 5, 6 |
| NFR9 | 3, 4, 5, 8 |
