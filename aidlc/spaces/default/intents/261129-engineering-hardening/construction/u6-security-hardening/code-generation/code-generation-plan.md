# Code Generation Plan — u6-security-hardening (U6)

## Summary

- Builds: secure random owner passwords; one allowed-action list that refuses any other engine call; checked arguments on file calls; a published app that cannot load outside test code; CSV exports that cannot run as formulas; and an honest attempt at the window sandbox
- Touches: new src/shared/engine-actions.ts, src/shared/csv.ts, src/shared/random-password.ts, src/main/ipc-args.ts, src/main/test-hook.ts and build/check-no-test-hook.ts; src/main/index.ts, src/main/engine-worker.ts, src/preload/index.ts, src/renderer/src/api.ts, src/engine/core.ts, tables.ts, tier1.ts, i18n.ts, build config, package.json, test/run-e2e.mjs, e2e workflow, architecture and release guides (English and Portuguese)
- Tests: 5 new test files with about 28 tests, each bug's regression test written first; `npm run e2e` also opens real windows and takes over the mouse and keyboard while it runs

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U6)
- Requirements: `inception/requirements-analysis/requirements.md` (FR6.4, FR6.5, FR6.6, FR6.9, NFR2, NFR3, NFR5, NFR7, NFR9)
- Design: `inception/domain-design/components.md` (EngineActionContract, EngineWorker, MainProcess, PreloadBridge, BuildTooling), `decisions.md` ADR-002, ADR-004, ADR-005
- Code knowledge base: `aidlc/spaces/default/codekb/PapyrusPDF/code-quality-assessment.md` R4, R5, R6, R9
- Current code read for this plan: `randomPassword()` uses `Math.random()` (src/engine/core.ts); the worker calls any function on the engine whose name does not start with `_` (src/main/engine-worker.ts); `read-file`, `write-file`, `check-writable`, `join-path` and `show-in-folder` check nothing (src/main/index.ts); `PAPIRO_E2E` with `PAPIRO_E2E_PACKAGED=1` imports and runs any module in the installed app; two `csvCell` copies (src/engine/tables.ts, src/engine/tier1.ts); `sandbox: false` because the preload is an ES module.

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

- **EngineAction** (src/shared/engine-actions.ts; ADR-002): `name`, argument checks, and `caller` (`renderer` or `main`). A compile-time check fails the type check when a public `PdfEngine` method is neither listed nor explicitly excluded. The file imports engine types only.
- **BuildVariant** (ADR-004): the published build (no test hook) and the test build (with the hook, its own output folders `out-test/` and `dist-test/`), so a test build can never be packaged as the installer.

## Steps

- [x] **Step 1 — Verify the runner and the click-through baseline.** Confirm the new test files run with `node --test`. On the unchanged code run `npm run e2e` once and record the result of all five scenarios; Step 9 compares against it.
- [x] **Step 2 — R4 regression test first (failing), then the fix.** `test/random-password.test.ts`: with `Math.random` replaced by a fixed value, protecting two copies must not produce the same generated owner password (fails today). New src/shared/random-password.ts draws from `crypto.getRandomValues` with rejection sampling (no bias), same alphabet and 24 characters; `core.ts` uses it. More tests: length and alphabet; a byte in the biased range is drawn again; an out-of-range length is refused. (FR6.4)
- [x] **Step 3 — R9 regression tests first (failing), then the fix.** `test/csv.test.ts`: cells starting with `=`, `+`, `-`, `@`, tab or carriage return, through both exports (`buildCsv`, `formatCommentsCsv`), are neutralised (fail today). New src/shared/csv.ts has the one `csvCell`: such a cell gets a leading `'` and is quoted when needed, checked on the raw text before line breaks are replaced or spaces trimmed. A plain signed number such as `-12,50` or `+3` stays a number: it cannot run as a formula, and changing it would break sums in exported tables (NFR3). Remove both old copies. More tests: leading spaces before `=`; quotes and separators; ordinary text unchanged; `-1+cmd` is neutralised. (FR6.9)
- [x] **Step 4 — Allowed-action list: regression tests first (failing).** `test/engine-actions.test.ts`: against a copy of today's dispatch rule, a TypeScript-private method (for example `serialize`), an inherited one (`toString`) and an unknown name must be refused. Record the failure. (FR6.5)
- [x] **Step 5 — Allowed-action list: fix.** src/shared/engine-actions.ts with `checkEngineCall(method, args, caller)`: own-property lookup only, basic argument checks (count, types, finite and non-negative page numbers, byte arrays, known enum values, absolute output paths). The worker enforces it for every call; the main process also refuses `main`-only actions (such as `printFiles`) when the renderer asks. The worker answers with a refusal code and the main process turns it into a translated message (pt, en, es). `api.ts` is typed from the list. More tests: every call in api.ts is allowed; every action named in `test/e2e.mjs` is allowed; `REWRITING_ACTIONS` are all listed; wrong argument types are refused; `main`-only actions are refused for the renderer. (FR6.5)
- [x] **Step 6 — File call checks.** New src/main/ipc-args.ts (pure): path must be a non-empty string, absolute, without a NUL character, and not a Windows device path (`\\.\`); bytes must be a `Uint8Array`; `join-path` parts must be strings and later parts may not leave the first folder. Regression tests first in `test/ipc-args.test.ts`. `read-file`, `write-file`, `check-writable`, `join-path`, `show-in-folder`, `convert-to-pdf`, `recent-add`, `recent-page` and `recent-remove` use it, with a translated error. Network shares (`\\server\share`) keep working. (FR6.5)
- [x] **Step 7 — Test hook out of the published build (R6).** Move every test-only path of `index.ts` behind a build-time constant and into src/main/test-hook.ts; electron-vite drops it unless built with `--mode e2e`. Scripts: `build` and `dist` without the hook; `build:e2e` (to `out-test/`); `dist:e2e` (an unpacked test build in `dist-test/`); `e2e` and `e2e:dist` use the test build. build/check-no-test-hook.ts scans `out/` for the hook (`PAPIRO_E2E` and the hook's marker) and fails; `dist` runs it before packaging. `test/test-hook.test.ts` (regression first): the checker reports a folder whose code has the hook and passes a clean one; a missing or empty folder is an error; the `dist` script runs the checker before packaging; `e2e` scripts use the test build. Environment variable names are kept, so existing scripts still work. (FR6.6)
- [x] **Step 8 — Workflow and ignore files.** `.github/workflows/e2e.yml` keeps working through `npm run e2e`; add `out-test/` and `dist-test/` to `.gitignore` and `biome.jsonc` (the ignore file needs this: without it, build output would show up as changes). (FR6.6)
- [x] **Step 9 — Sandbox attempt (ADR-005).** Build the preload as CommonJS, set `sandbox: true`, run the whole suite and `npm run e2e`. Keep it only when every test and all five scenarios pass; otherwise set it back to `false`, keep nothing of the attempt that is not needed, and record the exact blocking reason. If Step 1's baseline did not pass, the sandbox stays off and that is the recorded reason. (FR6.5)
- [x] **Step 10 — Smoke test on the packaged test build.** Run `npm run dist:e2e` and `npm run e2e:dist`; also run `npm run build` and the checker, and confirm that the published build ignores `PAPIRO_E2E`. Never publish anything. (FR6.6)
- [x] **Step 11 — Guides.** Update docs/ARCHITECTURE.md and docs/RELEASING.md with their Portuguese versions: the engine list, file checks, sandbox outcome, test build, CSV rule, secure passwords; the release checklist gains "launch the published installer once by hand" if it is not there. Update the `e2e:dist` lines in CONTRIBUTING (both languages). (NFR5, NFR9)
- [x] **Step 12 — Wire the tests and run everything.** Add the five test files to `test` and `test:coverage`; run lint, format check, type check, the unit-scoped command, coverage and build; record every result. (NFR3, NFR6, NFR7)

## Files

| File | Action |
|---|---|
| src/shared/engine-actions.ts, src/shared/csv.ts, src/shared/random-password.ts | create |
| src/main/ipc-args.ts, src/main/test-hook.ts, build/check-no-test-hook.ts | create |
| src/main/index.ts, src/main/engine-worker.ts, src/preload/index.ts | modify |
| src/renderer/src/api.ts, src/shared/i18n.ts | modify |
| src/engine/core.ts, src/engine/tables.ts, src/engine/tier1.ts | modify |
| electron.vite.config.ts, tsconfig.json (only if the build constant needs it), package.json, biome.jsonc, .gitignore | modify |
| test/run-e2e.mjs, .github/workflows/e2e.yml (only if needed) | modify |
| docs/ARCHITECTURE(.pt-BR).md, docs/RELEASING(.pt-BR).md, CONTRIBUTING(.pt-BR).md | modify |
| test/random-password.test.ts, test/csv.test.ts, test/engine-actions.test.ts, test/ipc-args.test.ts, test/test-hook.test.ts | create |

## Boundaries

- No change to features users see, other than neutralised CSV cells and clear refusals of invalid calls.
- File calls are checked for shape, not limited to files the person picked: opening from recent files, drag and drop and Explorer must keep working. This limit is recorded in the architecture guide.
- No network access is added; nothing is published, tagged or pushed.

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR6.4 | 2 |
| FR6.5 | 1, 4, 5, 6, 9 |
| FR6.6 | 7, 8, 10 |
| FR6.9 | 3 |
| NFR3, NFR6, NFR7 | 1, 12 |
| NFR5, NFR9 | 11 |
