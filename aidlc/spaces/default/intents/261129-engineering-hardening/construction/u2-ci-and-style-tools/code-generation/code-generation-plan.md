# Code Generation Plan — u2-ci-and-style-tools (U2)

## Summary

- Builds: the recorded test baseline, the style checker and formatter set-up (report-only for now), the pull request check and the manual click-through workflow on GitHub, and Dependabot
- Touches: package.json and package-lock.json (dev tools and scripts), eslint.config.js, .prettierrc.json, .prettierignore, .editorconfig (or biome.json if the fallback applies), .github/workflows/ci.yml, .github/workflows/e2e.yml, .github/dependabot.yml, test/tooling.test.ts
- Tests: 8 unit tests in one new test file that check the tooling and workflow files

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U2); map `unit-of-work-story-map.md` (FR2.1–FR2.6, FR3.1–FR3.3, FR3.6, FR8.1)
- Requirements: `inception/requirements-analysis/requirements.md` (FR2, FR3, FR8, NFR1, NFR8)
- Design: `inception/domain-design/components.md` (BuildTooling, CiWorkflows, TestSuite), `decisions.md` (ADR-004: the click-through tests run against a test build later; this unit only adds the manual workflow)
- Team practices: `aidlc/spaces/default/memory/team.md` (Deployment: pull request checks; Code Style; Testing Posture: coverage with no minimum)
- Units Generation answer UQ2: the style step only reports in this unit; u3-formatting-pass makes it blocking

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

- [x] **Step 1 — Record the measured baseline.** On the unchanged tree run `npm ci`, `npm run typecheck` and `npm test`, and record totals, passes and failures in `code-summary.md`. (Expected from the unit-1 check: type check clean, 87 tests passing.) (FR8.1)
- [x] **Step 2 — Check the style tools against TypeScript 7.** Read the published peer-dependency range of the current `typescript-eslint` release (`npm view typescript-eslint peerDependencies`) and confirm it accepts the project's TypeScript version (7.0.2). If it does, use ESLint + Prettier (Steps 3a–4a). If it does not, use Biome (Steps 3b–4b) and record why in `code-summary.md`. (FR3.6)
- [ ] **Step 3a — Install ESLint and Prettier (main path).** `npm install --save-dev --save-exact` of `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `globals`, `prettier`, each at its current release; `package-lock.json` updates with them. (FR3.1, FR3.2)
- [ ] **Step 4a — Configure ESLint and Prettier.** `eslint.config.js` (flat config: `@eslint/js` recommended, `typescript-eslint` recommended, `react-hooks` recommended rules for `src/renderer/**`; Node and browser globals per folder; ignores `out/`, `dist/`, `node_modules/`, `models/`, `aidlc/`, `.claude/`). `.prettierrc.json` matching today's style: 2-space indent, double quotes, semicolons, trailing commas `all`, LF, `printWidth` 120. `.prettierignore` with the same ignores plus `package-lock.json` and binary assets. (FR3.1, FR3.2)
- [x] **Step 3b/4b — Biome fallback (only if Step 2 says so).** `npm install --save-dev --save-exact @biomejs/biome`; `biome.json` with the same formatting settings, recommended lint rules and the same ignores. (FR3.6)
- [x] **Step 5 — Editor settings.** `.editorconfig`: UTF-8, LF, final newline, 2-space indent, trim trailing whitespace (except Markdown). (FR3.3)
- [x] **Step 6 — Scripts in package.json.** Add `lint` (ESLint with `--max-warnings 0`, or `biome lint`), `format` (write), `format:check` (check only), and `test:coverage` (the same test files as `test`, run with `node --test --experimental-test-coverage`). The existing scripts stay as they are. (FR3.1, FR3.2, FR2.3)
- [x] **Step 7 — Pull request check.** `.github/workflows/ci.yml`: runs on `pull_request` to `main` and `push` to `main`; one job on `windows-latest`, `timeout-minutes: 20`, `actions/setup-node` with Node 24 and npm cache; steps in order: `npm ci`, `npm run typecheck`, `npm run lint` (marked `continue-on-error: true` with a comment that u3-formatting-pass removes it), `npm run test:coverage`, `npm run build`, then `npm audit --audit-level=high` with `continue-on-error: true` (warns, never blocks). Read-only `permissions: contents: read`. If the OCR tests make the run exceed about 20 minutes, a note says how to move them to a parallel job (NFR1). (FR2.1, FR2.2, FR2.3, FR2.4, NFR1)
- [x] **Step 8 — Manual click-through workflow.** `.github/workflows/e2e.yml`: `workflow_dispatch` only, `windows-latest`, Node 24, `npm ci`, then `npm run e2e`; uploads `test/e2e-out` as an artifact. It does not run on pull requests. (FR2.6)
- [x] **Step 9 — Dependabot.** `.github/dependabot.yml`: weekly updates for `npm` and `github-actions` at `/`, with a small open-pull-request limit. Security alerts themselves are switched on by the owner in GitHub settings, as CONTRIBUTING describes. (FR2.5)
- [x] **Step 10 — Tooling test.** New `test/tooling.test.ts` (node:test, node:assert/strict, no new dependency; YAML read as text) checking: (1) `ci.yml` triggers on pull requests and pushes to `main`; (2) it runs on `windows-latest` with Node 24 and a timeout of at most 20 minutes; (3) its steps appear in the required order (install, type check, lint, tests with coverage, build); (4) the audit step cannot fail the job; (5) `e2e.yml` runs only on manual dispatch; (6) `dependabot.yml` covers `npm` and `github-actions`; (7) every script the workflows call exists in `package.json`; (8) the formatter settings match the team style (indent 2, double quotes, semicolons, width 120, LF). Error-case checks use small in-memory samples (a workflow missing the build step; a workflow on `ubuntu-latest`). Add the file to the `test` and `test:coverage` scripts. (FR2.1–FR2.6, FR3.1)
- [x] **Step 11 — Run everything.** Run `npm run lint` and `npm run format:check` once and record how many findings they report today (expected: many; they are fixed in u3), then the unit-scoped test command, then the whole suite with coverage, and record the results and the first coverage figure in `code-summary.md`. No source file outside the list in Files is changed in this unit. (FR8.1, NFR3)

## Files

| File | Action |
|---|---|
| package.json | modify (devDependencies, scripts `lint`, `format`, `format:check`, `test:coverage`, `test` gains test/tooling.test.ts) |
| package-lock.json | modify (lockfile for the new dev tools, written by npm) |
| eslint.config.js, .prettierrc.json, .prettierignore | create (main path) |
| biome.json | create (only on the fallback path, instead of the three above) |
| .editorconfig | create |
| .github/workflows/ci.yml | create |
| .github/workflows/e2e.yml | create |
| .github/dependabot.yml | create |
| test/tooling.test.ts | create |

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR2.1 | 7, 10 |
| FR2.2 | 7, 10 |
| FR2.3 | 6, 7, 11 |
| FR2.4 | 7, 10 |
| FR2.5 | 9, 10 |
| FR2.6 | 8, 10 |
| FR3.1 | 3a, 4a, 6, 10 |
| FR3.2 | 3a, 4a, 6 |
| FR3.3 | 5 |
| FR3.6 | 2, 3b/4b |
| FR8.1 | 1, 11 |
