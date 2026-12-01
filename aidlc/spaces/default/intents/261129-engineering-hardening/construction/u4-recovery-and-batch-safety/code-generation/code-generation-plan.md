# Code Generation Plan — u4-recovery-and-batch-safety (U4)

## Summary

- Builds: crash-recovery copies that a new session can never overwrite (and 1.0.2 copies still offered), recovery copies for every tab with unsaved changes, and batch processing that never overwrites a source or existing file
- Touches: new src/shared/recovery-ids.ts, new src/main/recovery-store.ts, new src/main/batch-output.ts, src/main/index.ts (recovery handlers), src/main/engine-worker.ts (batch output path), src/renderer/src/state.tsx (draft ids and auto-save loop), new src/renderer/src/autosave.ts, package.json (test script), 3 new test files
- Tests: 3 new test files with 18 tests in total, each bug's regression test written first and shown failing before its fix

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U4); map `unit-of-work-story-map.md` (FR6.1, FR6.3, FR6.8)
- Requirements: `inception/requirements-analysis/requirements.md` (FR6.1, FR6.3, FR6.8, NFR3, NFR4, NFR7)
- Design: `inception/domain-design/components.md` (RecoveryStore, RecoveryDraft entity, BatchJob entity, RendererState), `decisions.md` ADR-007 (unique draft ids; 1.0.2 `tab_<n>` drafts still listed as legacy)
- Code knowledge base: `aidlc/spaces/default/codekb/PapyrusPDF/code-quality-assessment.md` R1 (state.tsx `tab_${id}` ids restart each session; main/index.ts recovery handlers), R3 (engine-worker.ts `join(outDir, name)`), R8 (auto-save only the front tab)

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

- **RecoveryDraft** (owned by RecoveryStore; ADR-007, FR6.1, NFR4): `draftId` (unique across sessions: a per-session key made from the start time plus a random part, then the tab id), `createdAt`, `sourcePath`, `title`, `isLegacy` (true for 1.0.2 `tab_<n>` drafts). Stored in the existing `recovery/index.json` entries, which gain no new required field; `isLegacy` is computed when listing, not stored.
- **BatchJob.outputNames** (owned by EngineWorker; FR6.3): the resolved, collision-free output file name per source.

## Steps

- [x] **Step 1 — Verify the runner.** Confirm the three new test files run with `node --test` like the existing suite (pure TypeScript modules, no Electron, no React) and record the unit-scoped command in `unit-test-instructions.md`.
- [x] **Step 2 — Extract the recovery store unchanged.** Move the recovery-index reading, writing and file handling out of `src/main/index.ts` into `src/main/recovery-store.ts` (functions that take the recovery folder path, so tests can use a temporary folder inside `test/tmp/`); the IPC handlers in `index.ts` call it. No behaviour change; run the whole suite. (FR6.1 groundwork)
- [x] **Step 3 — R1 regression test first (failing).** `test/recovery.test.ts`: (a) simulate session 1 saving a draft for tab 1, then a new session saving a draft for its own tab 1 without restoring: session 1's draft must still exist; (b) a draft id from one session never equals one from another session, even for the same tab number. Run it and record the failure on the current code. (FR6.1)
- [x] **Step 4 — R1 fix.** New `src/shared/recovery-ids.ts`: `newSessionKey()` (start time plus a random part from `crypto.getRandomValues`) and `draftIdFor(sessionKey, tabId)`. `state.tsx` uses it for every `recoverySave` and `recoveryDelete` instead of `tab_${id}`. `recovery-store.ts` writes the draft file and then renames it into place (atomic), and lists drafts whose id has the old `tab_<n>` form with `isLegacy: true`, so 1.0.2 drafts are still offered for restore. Re-run Step 3's test until it passes. (FR6.1, NFR4)
- [x] **Step 5 — More recovery tests.** Add to `test/recovery.test.ts`: (c) a 1.0.2-style index entry `tab_3` is listed as legacy and can be loaded; (d) a missing or corrupt `index.json` gives an empty list, not a crash; (e) an index entry whose file is missing is skipped; (f) deleting a draft removes only that draft. (FR6.1, NFR4, NFR7)
- [x] **Step 6 — R8 regression test first (failing).** New pure module `src/renderer/src/autosave.ts` with `tabsToAutosave(tabs, frontTabId)` returning the tabs that need a recovery draft; on the current behaviour (front tab only) the new `test/autosave.test.ts` case "two tabs with unsaved changes, the background one is included" fails. Record the failure. (FR6.8)
- [x] **Step 7 — R8 fix.** `tabsToAutosave` returns every tab with unsaved changes; the auto-save interval in `state.tsx` saves each of them, reading a background tab's bytes through its own engine session (`engineAt(id)`), one at a time. Re-run until green. Add tests: (b) a tab with no unsaved changes is skipped; (c) no tabs gives an empty list; (d) a tab whose save fails does not stop the others (the loop catches and reports per tab). (FR6.8, NFR7)
- [x] **Step 8 — R3 regression test first (failing).** New pure module `src/main/batch-output.ts` with `resolveOutputPath(outDir, fileName, exists)`; the new `test/batch-output.test.ts` case "output folder equals the source folder, the original is not overwritten" fails against a stand-in that mirrors today's `join(outDir, name)`. Record the failure. (FR6.3)
- [x] **Step 9 — R3 fix.** `resolveOutputPath` returns `name.pdf` when free, otherwise `name (processed).pdf`, then `name (processed 2).pdf`, and so on, checking every candidate against existing files and names already produced in the same batch. `engine-worker.ts` uses it for every batch output. Re-run until green. Add tests: (b) two sources with the same file name in one batch get different outputs; (c) a name with dots and spaces (`my.report v2.pdf`) keeps its stem; (d) suffixes keep counting when `(processed)` and `(processed 2)` already exist; (e) the processed suffix text comes from the i18n dictionaries in pt, en and es. (FR6.3, NFR7)
- [x] **Step 10 — i18n keys.** Add the batch suffix word to the three dictionaries in `src/shared/i18n.ts` (pt "processado", en "processed", es "procesado"), keeping the identical-key-set test green. (FR6.3)
- [x] **Step 11 — Wire the tests and run everything.** Add the three new test files to the `test` and `test:coverage` scripts; run `npm run lint`, `npm run format:check`, `npm run typecheck`, the unit-scoped command, `npm run test:coverage` and `npm run build`; record results, each regression test's failing-then-passing output, and the coverage figure in `code-summary.md`. (NFR3, NFR6)

## Files

| File | Action |
|---|---|
| src/shared/recovery-ids.ts | create |
| src/main/recovery-store.ts | create (extracted from index.ts, then fixed) |
| src/main/batch-output.ts | create |
| src/renderer/src/autosave.ts | create |
| src/main/index.ts | modify (recovery handlers call the store) |
| src/main/engine-worker.ts | modify (batch outputs use resolveOutputPath) |
| src/renderer/src/state.tsx | modify (draft ids; auto-save every dirty tab) |
| src/shared/i18n.ts | modify (one new key in pt, en, es) |
| package.json | modify (test and test:coverage scripts) |
| test/recovery.test.ts, test/autosave.test.ts, test/batch-output.test.ts | create |

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR6.1 | 2, 3, 4, 5 |
| FR6.3 | 8, 9, 10 |
| FR6.8 | 6, 7 |
