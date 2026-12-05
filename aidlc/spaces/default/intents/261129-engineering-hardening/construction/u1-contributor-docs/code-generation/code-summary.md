# Code Summary — u1-contributor-docs (U1)

## Files Created or Modified

| File | Action | Requirement |
|---|---|---|
| CONTRIBUTING.md, CONTRIBUTING.pt-BR.md | created | FR1.1, FR1.9, FR2.7, FR7.1 |
| docs/ARCHITECTURE.md, docs/ARCHITECTURE.pt-BR.md | created | FR1.2, FR1.9 |
| docs/RELEASING.md, docs/RELEASING.pt-BR.md | created | FR1.3, FR1.9 |
| SECURITY.md, SECURITY.pt-BR.md | created | FR1.5, FR1.9 |
| CODE_OF_CONDUCT.md, CODE_OF_CONDUCT.pt-BR.md | created | FR1.6, FR1.9 |
| .github/ISSUE_TEMPLATE/bug_report.md, feature_idea.md, config.yml | created | FR1.7, FR7.1 |
| .github/pull_request_template.md | created | FR1.7 |
| NOTICE | created | FR1.8 |
| README.md | modified (Development section in both language halves only) | FR1.4 |
| package.json | modified (`test` script gains `test/docs.test.ts` only) | FR1.4, NFR9 |
| test/docs.test.ts | created | FR1.4, FR1.9, NFR9 |

## Key Implementation Decisions

- Scripts that the style-tools unit adds later (`lint`, `format`, `format:check`) may be named only on a line containing the word `style-tools`; the docs checker excuses only those three names, so the marker cannot hide a typo in another script.
- The checker reads every document pair, the Markdown templates and README.md, and checks `npm run <x>`, `npm test` and `npm start` against `package.json`.
- Section parity counts only `## ` headings outside code fences; each English/Portuguese pair must sit in the same folder and link to each other by file name.
- README Development section now uses `npm ci` (team practice) and links to the new documents; the rest of the README is unchanged.
- NOTICE records the `@tesseract.js-data` language packs as MIT, following `package-lock.json` and the code knowledge base, which differs from the plan's Step 7 wording (Apache-2.0); tesseract.js itself is Apache-2.0.
- The code of conduct points private reports to GitHub's private advisory form (no e-mail written into the repository), plus GitHub's "Report content".
- RELEASING adds "launch the published installer once by hand" (ADR-004); ARCHITECTURE's security table shows today's `sandbox: false` and the planned changes (ADR-004, ADR-005) for the docs-refresh unit to update.

## Test Coverage Summary

- Unit-scoped: `node --test test/docs.test.ts` — tests 7, pass 7, fail 0, cancelled 0, skipped 0.
- Whole suite after the change: `npm test` — tests 26, pass 16, fail 10. Baseline before the change: tests 19, pass 9, fail 10. The same 10 engine test files fail to load with `ERR_MODULE_NOT_FOUND: Cannot find package 'mupdf'` because dependencies are not installed on this machine (expected; the measured functional baseline is taken in u2-ci-and-style-tools). No new failure.
- Coverage percentage: not measured (no coverage tool configured yet; u2 adds the report).

## Tests Written but Not Executed

- None. The engine test files that fail to load are existing tests, not written here.

## Deviations from the Plan

- Step 7: tesseract.js language data licence recorded as MIT (lockfile and code knowledge base), not Apache-2.0 as the plan wording said.
- Step 11: results are recorded here by the orchestrator, since the developer writes nothing under the record directory except plan ticks.

## Follow-ups for Later Units

- u10-docs-refresh removes the `style-tools` markers once the scripts exist, re-checks every command, and updates the ARCHITECTURE security table and RELEASING smoke-test step for the ADR-004 and ADR-005 outcomes.
- The owner creates the `idea` label and issues and switches on branch protection, private vulnerability reporting and Dependabot alerts, following CONTRIBUTING "Maintainer settings"; the required status check can be chosen only after the u2 workflow has run once.
