# Code Generation Plan — u1-contributor-docs (U1)

## Summary

- Builds: the contributor documents (English plus Brazilian Portuguese), GitHub templates, NOTICE, and a docs-consistency test
- Touches: CONTRIBUTING*.md, SECURITY*.md, CODE_OF_CONDUCT*.md, docs/ARCHITECTURE*.md, docs/RELEASING*.md, NOTICE, .github/ISSUE_TEMPLATE/, .github/pull_request_template.md, README.md (development section only), test/docs.test.ts, package.json (test script only)
- Tests: 7 unit tests in one new test file that check the documents themselves

## Inputs

- Unit definition: `inception/units-generation/unit-of-work.md` (U1), map `unit-of-work-story-map.md` (FR1.1–FR1.9, FR2.7, FR7.1)
- Requirements: `inception/requirements-analysis/requirements.md` (FR1, FR2.7, FR7.1, NFR9)
- Design: `inception/domain-design/components.md` (ContributorDocumentation), `decisions.md` (ADR-004 release smoke test, ADR-005 sandbox)
- Code knowledge base: `aidlc/spaces/default/codekb/PapyrusPDF/` (architecture.md, api-documentation.md, component-inventory.md, technology-stack.md, dependencies.md) as the source for the architecture guide
- Team practices: `aidlc/spaces/default/memory/team.md` (Way of Working, Deployment, Testing Posture, Code Style)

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

- [x] **Step 1 — Verify the test runner.** Confirm `node --test` runs a `.ts` test file directly on Node 24 (as the existing suite does) and record the exact unit-scoped command in `unit-test-instructions.md`. No dependency is installed by this unit. (FR1)
- [x] **Step 2 — CONTRIBUTING.md and CONTRIBUTING.pt-BR.md.** Prerequisites (Windows 10/11 x64, Node 24.2 or later, Git), `npm ci`, `npm run dev`, `npm run typecheck`, `npm test`, `npm run e2e`; branch naming `<type>/<short-topic>`, pull requests to `main`, squash-merge after green checks, Conventional Commit titles; test expectations (bug fix = failing test first; new behaviour comes with tests); the project's permanent rules (offline only; keep tests green; never rename a saved name without keeping the old one working); link to the ideas list. Scripts that a later unit adds (`lint`, `format`, `format:check`) are marked "added by the style-tools change". (FR1.1, FR1.9, FR7.1)
- [x] **Step 3 — docs/ARCHITECTURE.md and docs/ARCHITECTURE.pt-BR.md.** Process model (main, engine worker, preload bridge, renderer) with a Mermaid diagram and text fallback; the engine library and its parts; the IPC contract summary (channels, the bridge, the worker protocol, trust boundaries); the main flows (open, edit and save, OCR, print, signing) in short form; build and packaging; known security posture, including today's `sandbox: false` and the planned changes (ADR-004, ADR-005), to be updated by the docs-refresh unit. Derived from the code knowledge base, not invented. (FR1.2, FR1.9)
- [x] **Step 4 — docs/RELEASING.md and docs/RELEASING.pt-BR.md.** The five-step release checklist from team practices, plus launching the published installer once by hand (ADR-004 consequence) and the rollback procedure. (FR1.3, FR1.9)
- [x] **Step 5 — SECURITY.md / SECURITY.pt-BR.md and CODE_OF_CONDUCT.md / CODE_OF_CONDUCT.pt-BR.md.** Private vulnerability reporting through GitHub's "Report a vulnerability" (security advisories), supported version (latest release), what is in scope (the desktop app; no servers). Code of conduct based on the Contributor Covenant 2.1, with a contact through the repository's issues or private advisories (no personal e-mail written into the file). (FR1.5, FR1.6, FR1.9)
- [x] **Step 6 — GitHub templates.** `.github/ISSUE_TEMPLATE/bug_report.md`, `.github/ISSUE_TEMPLATE/feature_idea.md` (label `idea`), `.github/ISSUE_TEMPLATE/config.yml` (points security reports to SECURITY.md), `.github/pull_request_template.md` with the checklist: tests added or updated, checks green, docs updated (both languages). Templates are bilingual in one file (English first, Portuguese below). (FR1.7, FR7.1)
- [x] **Step 7 — NOTICE.** Lists the bundled PaddleOCR models (models/ocr, Apache-2.0) and the runtime libraries with their licences as recorded in the code knowledge base (`dependencies.md`, `technology-stack.md`): mupdf (AGPL-3.0), onnxruntime-node (MIT), tesseract.js and its language data (Apache-2.0), node-forge (BSD-3-Clause / GPL-2.0 dual), Electron (MIT), React (MIT). Any licence the knowledge base does not state is checked against the package's own `license` field in `package-lock.json` before writing. (FR1.8)
- [x] **Step 8 — Branch protection and ideas list guidance.** A "Maintainer settings" section in CONTRIBUTING (both languages) telling the owner how to switch on branch protection for `main` (require a pull request and the pull request check, no required reviewer), and a "Ideas for later" section listing what goes on the ideas list as `idea` issues: R11–R16 from the code review, installer code signing, automatic updates, automated release workflow, published checksums. The issues themselves are created by the owner; this work does not create GitHub issues or change repository settings. (FR2.7, FR7.1)
- [x] **Step 9 — README development section.** Replace only the README's development section (both language halves) with a short pointer list to CONTRIBUTING, docs/ARCHITECTURE and docs/RELEASING, keeping the existing commands that match `package.json`; the rest of the README is unchanged. (FR1.4)
- [x] **Step 10 — Docs-consistency test.** New `test/docs.test.ts` (node:test, node:assert/strict) that reads the documents and checks: (1) every required document exists; (2) each English document has a Brazilian Portuguese version and the two link to each other; (3) each pair has the same number of `##` sections; (4) every `npm run <script>` named in the documents exists in `package.json`, except scripts explicitly marked as added by the style-tools change; (5) a document naming an unknown script fails the check (tested against an in-memory sample); (6) a pair with a missing section fails the check (in-memory sample); (7) NOTICE names every directory under `models/`. Add the file to the `test` script in `package.json`. (FR1.4, FR1.9, NFR9)
- [x] **Step 11 — Run the tests.** Run the unit-scoped command, then the whole existing suite, and record both results in `code-summary.md`. The whole suite is expected to match the recorded baseline (dependencies are not installed by this unit, so engine test files may still fail to load as in the baseline). (NFR3)

## Files

| File | Action |
|---|---|
| CONTRIBUTING.md, CONTRIBUTING.pt-BR.md | create |
| docs/ARCHITECTURE.md, docs/ARCHITECTURE.pt-BR.md | create |
| docs/RELEASING.md, docs/RELEASING.pt-BR.md | create |
| SECURITY.md, SECURITY.pt-BR.md | create |
| CODE_OF_CONDUCT.md, CODE_OF_CONDUCT.pt-BR.md | create |
| NOTICE | create |
| .github/ISSUE_TEMPLATE/bug_report.md, feature_idea.md, config.yml | create |
| .github/pull_request_template.md | create |
| README.md | modify (development section only; the requirement FR1.4 asks for it) |
| package.json | modify (add test/docs.test.ts to the `test` script only) |
| test/docs.test.ts | create |

## Requirement Traceability

| Requirement | Plan steps |
|---|---|
| FR1.1 | 2 |
| FR1.2 | 3 |
| FR1.3 | 4 |
| FR1.4 | 9, 10 |
| FR1.5 | 5 |
| FR1.6 | 5 |
| FR1.7 | 6 |
| FR1.8 | 7 |
| FR1.9 | 2–5, 10 |
| FR2.7 | 8 |
| FR7.1 | 2, 6, 8 |
