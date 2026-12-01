# Code Generation Plan — u5-signed-pdf-save (U5)

## Summary

- Builds: saving a digitally signed PDF keeps its signatures valid (changes are appended instead of rewriting the file), a warning with Cancel before any action that would break a signature, and signature checks that read the file on disk so an unchanged file is never reported as tampered
- Touches: new src/shared/signature-policy.ts (the one list of rewriting actions), src/engine/sign.ts (detect signatures), src/engine/core.ts (incremental save, rewrite tracking), new src/renderer/src/rewrite-guard.ts, src/renderer/src/api.ts (engine calls go through the guard), src/renderer/src/state.tsx (warning dialog, save warning fallback), src/renderer/src/features.ts (verification reads the file on disk), src/shared/i18n.ts (warning texts), package.json (test scripts), 2 new test files
- Tests: 2 new test files with about 14 tests, the signature-breaking save regression written first and shown failing before its fix

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U5); map `unit-of-work-story-map.md` (FR6.2)
- Requirements: `inception/requirements-analysis/requirements.md` (FR6.2, NFR3, NFR7)
- Design: `inception/domain-design/components.md` (PdfEngineCore, DigitalSignatures, RendererState, RendererFeatureCommands), `decisions.md` ADR-006 (incremental save for signed documents, warning before rewriting actions, verification reads the bytes on disk, warning on every save if incremental save is unavailable)
- Code knowledge base: `aidlc/spaces/default/codekb/PapyrusPDF/code-quality-assessment.md` R2 (every save rewrites the whole file with `garbage,compress,objstms`; `verifySignatures()` falls back to re-serialised bytes)
- Current code read for this plan: `PdfEngine.save()` → `serialize()` → `saveToBuffer("garbage,compress,objstms")` (src/engine/core.ts); `verifySignatures(rawBytes?)` uses `baselineBytes ?? peekBytes()`, and `baselineBytes` is null for files over 15 MB; the renderer's `verifySignatures` (src/renderer/src/features.ts) passes no bytes; `signDigital` writes the signed copy to disk and adopts it.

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

- **SignaturePolicy** (new, src/shared/signature-policy.ts; ADR-006, Units Generation note on a single owner): `REWRITING_ACTIONS`, the one list of engine method names that must rewrite the whole file — `deletePages`, `reorderPages`, `rotatePages`, `cropPages`, `exportCompressed`, `exportOptimized`, `applyRedactions`, `applyAllRedactions`, `redactByPatterns`, `flatten`, `exportProtected`, `exportUnprotected`, `removeWatermarks`, `sanitizeMetadata`, `editText`, `replaceText` (the developer confirms each name against `PdfEngine` and adds any other method that rewrites existing content); `isRewritingAction(name)`. Read by both the engine and the renderer.
- **PdfEngine signature state** (src/engine/core.ts): `hasSignatures()` (true when the open document has at least one signature field with a value, detected in src/engine/sign.ts), `needsFullRewrite` (set when a rewriting action runs on a signed document, cleared after a save), `incrementalAvailable` (whether this `mupdf` build can append changes, found once by a probe), and `saveMode()` returning `"incremental"`, `"rewrite"` or `"normal"` (unsigned documents keep today's save).

## Steps

- [x] **Step 1 — Verify the runner.** Confirm the two new test files run with `node --test` like the existing suite (the engine tests already run MuPDF and node-forge under Node; the renderer guard is a pure module with no React or Electron import) and record the unit-scoped command in `unit-test-instructions.md`. Reuse `generateTestPfx` and the signing flow from `test/tier2.test.ts`.
- [x] **Step 2 — R2 regression tests first (failing).** New `test/signed-save.test.ts`: (a) sign a test PDF, open the signed bytes, add a text comment, call `save()`, then verify the saved bytes: every signature must still be `valid` and the saved file must start with the original signed bytes (changes appended); (b) open a signed PDF, change nothing, and verify through the bytes read from disk: it must not report `tampered`. Run them and record the failure on the current code. (FR6.2)
- [x] **Step 3 — Detect signatures.** In src/engine/sign.ts add `documentHasSignatures(doc)` (any `/Sig` field with a value, reusing what `verifyPdfSignatures` already walks); `PdfEngine.hasSignatures()` calls it and the result is included in `DocInfo` as `signed`. (FR6.2)
- [x] **Step 4 — Incremental save (R2 fix).** In src/engine/core.ts: probe once whether `saveToBuffer("incremental")` works and gives output that starts with the opened bytes; for a signed document with no rewriting action since it was opened or last saved, `save()` appends the changes incrementally (no `garbage`, `compress` or `objstms`, which would rewrite it), then reopens from those bytes as today so undo-after-save keeps working. Unsigned documents keep today's save byte for byte. Re-run Step 2's tests until they pass. (FR6.2, NFR3)
- [x] **Step 5 — Rewrite tracking.** New src/shared/signature-policy.ts with `REWRITING_ACTIONS` and `isRewritingAction`; the engine sets `needsFullRewrite` when one of those actions runs on a signed document, so the next save rewrites (signatures are then knowingly broken) and the info reports it. Add tests: (c) after `deletePages` on a signed document `saveMode()` is `"rewrite"`; (d) an unsigned document's `saveMode()` is `"normal"` and its saved bytes are unchanged from today's options; (e) every name in `REWRITING_ACTIONS` is a real `PdfEngine` method (keeps the list current); (f) when the incremental probe fails, `saveMode()` for a signed document is `"rewrite"` (fallback). (FR6.2, NFR7)
- [x] **Step 6 — Verification reads the file on disk.** src/renderer/src/features.ts `verifySignatures`: when the tab has a file path, read it with `window.papiro.readFile(path)` and pass the bytes to `engine.verifySignatures(bytes)`; with no path, the engine uses the bytes it opened or last saved, never re-serialised bytes. In core.ts, `verifySignatures()` without bytes uses the opened or last-saved bytes even over 15 MB (kept for signed documents only, so memory use for other files is unchanged). Add test (g): a signed file larger than the 15 MB snapshot limit verifies as `valid` without passing bytes. (FR6.2)
- [x] **Step 7 — Warning with Cancel before rewriting actions.** New pure module src/renderer/src/rewrite-guard.ts: `guardEngineCall(method, signed, confirm)` returns true to go ahead; it asks `confirm` only when the document is signed and `isRewritingAction(method)`. The engine proxy in src/renderer/src/api.ts runs every call through it with a confirm function that state.tsx registers (the app's own dialog, "This document is digitally signed. This action rewrites the file and the signatures will no longer be valid." with Continue and Cancel); Cancel stops the call and nothing changes. Add test file `test/rewrite-guard.test.ts`: (a) a rewriting action on a signed document asks and Cancel stops it; (b) Continue lets it run; (c) a rewriting action on an unsigned document does not ask; (d) an appendable action (adding a comment) on a signed document does not ask; (e) a failing confirm (it throws) is treated as Cancel. (FR6.2)
- [x] **Step 8 — Fallback warning on save.** When the engine reports `saveMode()` `"rewrite"` for a signed document (incremental save unavailable, or a rewriting action already accepted), state.tsx shows the same kind of warning before Save and Save As, with Cancel; Cancel leaves the file on disk untouched. Add test (f) to `test/rewrite-guard.test.ts` for the pure "should warn before saving" decision. (FR6.2)
- [x] **Step 9 — i18n keys.** Add the warning title, the two messages (before an action, before a save) and the Continue label to pt, en and es in src/shared/i18n.ts, keeping the identical-key-set test green. (FR6.2)
- [x] **Step 10 — Wire the tests and run everything.** Add the two new test files to the `test` and `test:coverage` scripts; run `npm run lint`, `npm run format:check`, `npm run typecheck`, the unit-scoped command, `npm run test:coverage` and `npm run build`; record results, the regression tests' failing-then-passing output, and the coverage figure in `code-summary.md`. (NFR3, NFR6)

## Files

| File | Action |
|---|---|
| src/shared/signature-policy.ts | create |
| src/engine/sign.ts | modify (signature detection) |
| src/engine/core.ts | modify (incremental save, rewrite tracking, verification bytes) |
| src/engine/types.ts | modify (`signed` in DocInfo) |
| src/renderer/src/rewrite-guard.ts | create |
| src/renderer/src/api.ts | modify (engine calls go through the guard) |
| src/renderer/src/state.tsx | modify (warning dialog, save warning) |
| src/renderer/src/features.ts | modify (verification reads the file on disk) |
| src/shared/i18n.ts | modify (warning texts in pt, en, es) |
| package.json | modify (test and test:coverage scripts) |
| test/signed-save.test.ts, test/rewrite-guard.test.ts | create |

## Boundaries

- Signing itself (`signDigital`, `signPdfBytes`) and certificate handling are unchanged.
- No network access is added; everything stays offline.
- If the `mupdf` package cannot append changes, nothing is faked: every save of a signed document warns (ADR-006 fallback), and this is recorded in `code-summary.md`.

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR6.2 | 2, 3, 4, 5, 6, 7, 8, 9 |
| NFR3 | 4, 10 |
| NFR7 | 5, 10 |
