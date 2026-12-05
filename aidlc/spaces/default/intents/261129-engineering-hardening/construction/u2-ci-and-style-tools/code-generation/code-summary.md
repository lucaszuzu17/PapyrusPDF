# Code Summary — u2-ci-and-style-tools (U2)

## Files Created or Modified

| File | Action | Requirement |
|---|---|---|
| package.json | modified: devDependency `@biomejs/biome` 2.6.9 (exact); scripts `lint`, `format`, `format:check`, `test:coverage`; `test/tooling.test.ts` added to `test` and `test:coverage` | FR3.1, FR3.2, FR3.6, FR2.3 |
| package-lock.json | modified by npm for Biome | FR3.6 |
| biome.json | created (formatter: 2-space, LF, width 120, double quotes, semicolons, trailing commas all; lint: recommended preset; ignores build outputs, models, aidlc, .claude, test outputs, lockfile) | FR3.1, FR3.2, FR3.6 |
| .editorconfig | created | FR3.3 |
| .github/workflows/ci.yml | created (pull request and push to main; windows-latest; Node 24; 20-minute timeout; npm ci, typecheck, lint report-only, test:coverage, build, npm audit warn-only; contents: read) | FR2.1–FR2.4, NFR1 |
| .github/workflows/e2e.yml | created (manual dispatch only; npm ci, npm run e2e; uploads test/e2e-out) | FR2.6 |
| .github/dependabot.yml | created (npm and github-actions, weekly) | FR2.5 |
| test/tooling.test.ts | created (8 tests) | FR2.1–FR2.6, FR3.1 |

ESLint and Prettier files (`eslint.config.js`, `.prettierrc.json`, `.prettierignore`) were not created: the fallback path applied.

## Key Implementation Decisions

- **Step 2 chose Biome.** `typescript-eslint` 8.74.0 (and canary 8.74.1-alpha.7) declares peer `typescript >=4.8.4 <6.1.0`; the project uses TypeScript 7.0.2, so the plan's fallback (FR3.6) applied. Biome 2.6.9 replaces ESLint and Prettier with the same style settings; `lint` uses `--error-on-warnings`, the equivalent of `--max-warnings 0`.
- React hooks rules come from Biome's own `useExhaustiveDependencies` and related rules, applied repo-wide.
- The CI lint step has `continue-on-error: true` with a comment that u3-formatting-pass removes it (Units Generation UQ2).
- No existing source file was reformatted or lint-fixed in this unit.
- Action versions: actions/checkout@v5, actions/setup-node@v5, actions/upload-artifact@v4 (Dependabot keeps them current).

## Measured Baseline (FR8.1, unchanged tree)

- `npm ci`: succeeded, 371 packages, 6 moderate audit findings.
- `npm run typecheck`: clean (exit 0).
- `npm test`: tests 87, pass 87, fail 0, cancelled 0, skipped 0.

## Test Coverage Summary

- Unit-scoped: `node --test test/tooling.test.ts` — tests 8, pass 8, fail 0.
- Whole suite: `npm run test:coverage` — tests 95, pass 95, fail 0 (87 baseline + 8 new; no regressions).
- First coverage figure: 96.18% lines, 75.32% branches, 92.04% functions, over the files the tests load (most renderer files are not loaded by any test, so they are not in the figure). No floor this round.
- `npm run build` succeeds; `npm audit --audit-level=high` exits 0 (moderate findings only).

## Style Findings Today (report-only until u3)

- `npm run lint`: 169 errors, 321 warnings, 20 infos (510 findings) in 43 of 87 files; largest groups `style/noNonNullAssertion` (138), `complexity/useSimpleNumberKeys` (81), `style/noDescendingSpecificity` (78, CSS), `a11y/useButtonType` (49), `correctness/useExhaustiveDependencies` (37).
- `npm run format:check`: 66 of 86 files need formatting.

## Tests Written but Not Executed

- The pull request and click-through workflows themselves have not run on GitHub yet: nothing is pushed in this work. They run the first time a branch is pushed and a pull request opened.

## Deviations from the Plan

- Fallback path (Steps 3b/4b) taken instead of Steps 3a/4a, as Step 2 provides.

## Follow-ups for Later Units

- u3-formatting-pass: remove `continue-on-error` from the lint step, run the formatting pass, fix or justify the lint findings, and decide whether Markdown stays in Biome's formatting scope (Biome 2.6.9 also formats Markdown, which flags README.md and CHANGELOG.md, the owner's files).
- u10-docs-refresh: the docs' `style-tools` markers can go; the docs still say ESLint/Prettier where the team practice named them, and should say Biome.
- Owner: after the first workflow run, choose the required status check in branch protection and switch on Dependabot alerts.
