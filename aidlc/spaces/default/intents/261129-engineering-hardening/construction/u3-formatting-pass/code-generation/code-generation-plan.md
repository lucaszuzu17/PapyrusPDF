# Code Generation Plan — u3-formatting-pass (U3)

## Summary

- Builds: the first whole-repository formatting pass, the clean-up of today's style findings, and the switch that makes the style check (and a format check) block pull requests
- Touches: every source and test file (formatting only), the files with style findings (src/, test/, build/), biome.json, .github/workflows/ci.yml, test/tooling.test.ts
- Tests: 2 new tests in test/tooling.test.ts, plus the whole existing suite (95 tests) as the proof that nothing changed in behaviour

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U3); map `unit-of-work-story-map.md` (FR3.4, FR3.5)
- Requirements: `inception/requirements-analysis/requirements.md` (FR3.4, FR3.5, NFR3, NFR6)
- u2 results: `construction/u2-ci-and-style-tools/code-generation/code-summary.md` (Biome 2.6.9; 510 lint findings in 43 files; 66 files need formatting; Markdown also formatted by Biome)
- u2 review: the CI does not yet run `format:check`
- Team practices: `aidlc/spaces/default/memory/team.md` (Code Style: zero warnings; every suppression states its reason; the first formatting pass has no other change in it)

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

- [x] **Step 1 — Keep Markdown out of the formatter.** In `biome.json`, exclude Markdown files from formatting, so README.md, CHANGELOG.md and the contributor documents stay exactly as written (README.md and CHANGELOG.md are the owner's files). (FR3.4)
- [x] **Step 2 — Formatting pass, nothing else.** Run `npm run format` once over the repository and change nothing by hand in this step. Then run `npm run typecheck` and `npm test`: both must match the baseline (type check clean, 95 tests pass). This step's changes are kept separate from Step 3's so they can go into their own commit and be reviewed apart. (FR3.4)
- [x] **Step 3 — Apply only Biome's safe fixes.** Run `npx biome lint --write .` (safe fixes only, never `--unsafe`), then type check and run the whole suite again. (FR3.5)
- [x] **Step 4 — Settle the three style-only rules.** Three rule groups flag style rather than defects and would need hundreds of hand edits with real behaviour risk: `style/noNonNullAssertion` (138), `complexity/useSimpleNumberKeys` (81) and `style/noDescendingSpecificity` (78, CSS). Turn these three off in `biome.json`, each with a comment saying why. Every correctness, suspicious, security and accessibility rule stays on. (FR3.5, NFR6)
- [x] **Step 5 — Fix or justify every remaining finding by hand.** For each remaining finding, fix it when the fix cannot change behaviour (for example `type="button"` on a button that is not inside a form). Otherwise leave the code and add a `biome-ignore` comment on that line stating the reason. Review each of the 8 existing `eslint-disable-line react-hooks/exhaustive-deps` comments and the `useExhaustiveDependencies` findings: add the missing dependency where that is provably safe, otherwise replace the old comment with a `biome-ignore` that states why. Run type check and the whole suite after each file group (main, preload, renderer, engine, tests). (FR3.5)
- [x] **Step 6 — Make the style check block.** In `.github/workflows/ci.yml`, remove `continue-on-error` from the lint step (and its comment), and add a `npm run format:check` step right after it, also blocking. The audit step stays warn-only. (FR3.4, FR3.5, FR2.2)
- [x] **Step 7 — Tests for the new rule.** Add two tests to `test/tooling.test.ts`: (1) the lint step and the format-check step can fail the job (no `continue-on-error`), with an in-memory sample that shows the check catches a report-only lint step; (2) `biome.json` keeps Markdown out of formatting and keeps the correctness and accessibility rule groups on, with an in-memory sample that turns one off. (FR3.4, FR3.5)
- [x] **Step 8 — Run everything.** `npm run lint` must report 0 errors and 0 warnings, `npm run format:check` must report no files to format, then `npm run typecheck`, the unit-scoped test command, `npm run test:coverage` and `npm run build`. Record all results, the number of findings fixed by hand, and the number left with a reasoned `biome-ignore` in `code-summary.md`. (FR3.4, FR3.5, NFR3, NFR6)

## Files

| File | Action |
|---|---|
| biome.json | modify (Markdown excluded from formatting; three style-only rules off, each with a reason) |
| src/**, test/**, build/** (TypeScript, TSX, CSS, JS) | modify (formatting in Step 2; safe and hand fixes or reasoned ignores in Steps 3–5; no behaviour change) |
| .github/workflows/ci.yml | modify (lint blocking; format check added) |
| test/tooling.test.ts | modify (2 new tests) |

README.md, CHANGELOG.md and the Markdown documents are not changed.

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR3.4 | 1, 2, 6, 7, 8 |
| FR3.5 | 3, 4, 5, 6, 7, 8 |
