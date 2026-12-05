# CI Configuration

Upstream: the `code-summary` of U1 to U10, `build-and-test-summary` and `test-results` (`build-test-results`) of Build and Test. The configuration was written in U2; this step checked it against the finished code and made three small changes.

## Pull Request Check — .github/workflows/ci.yml

- **When:** every pull request to `main` and every push to `main`.
- **Where:** `windows-latest`, Node 24, read-only permissions, no secrets, 20 minutes at most.
- **Steps, in order:** `npm ci`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test:coverage`, `npm run build`, then `npm audit --audit-level=high` (warns only).
- **Check name for branch protection:** "Check (Windows, Node 24)".

## Click-through Tests — .github/workflows/e2e.yml

- Started by hand; `npm ci`, `npm run e2e`, screenshots uploaded even when a scenario fails.

## Dependency Updates — .github/dependabot.yml

- npm and GitHub Actions.

## Changes Made in This Step

| File | Change | Why |
|---|---|---|
| test/run-e2e.mjs | opens the app with `--lang=pt-BR` | the scripts click Portuguese labels and GitHub's machines are in English. Shown to matter: with `--lang=en-US` the main scenario fails at its first button, on the plain and on the packaged build |
| .github/workflows/ci.yml | the test step has its own limit of 8 minutes | the OCR tests sometimes hang under coverage; the job then fails early instead of after 20 minutes |
| test/tooling.test.ts | a test for both | a later change cannot undo them unnoticed |
| CONTRIBUTING, RELEASING, ARCHITECTURE (English and Portuguese) | the advice about a Windows in Portuguese removed | no longer true |

After the changes: 243 tests pass; `npm run e2e` and `npm run e2e:dist` 5 of 5 each. A first version of the language change passed the switch before the app's file and made the features scenario hang (3 runs): its second-instance check read the wrong argument. The order was corrected.

## Not Verified

- **The workflows have never run on GitHub**, because nothing was pushed. The first pull request is the first run; NFR1 (about 20 minutes) is measured there. Locally the same steps take under 2 minutes.
- Some fonts or Windows features may be missing on GitHub's machines. Tests that need Calibri skip themselves; others may not.
- Artifact repositories: none (releases are manual).
