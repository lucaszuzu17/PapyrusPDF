# Unit Test Instructions — u2-ci-and-style-tools (U2)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`, running the TypeScript test file directly, like the existing suite. No new test dependency; the workflow and Dependabot YAML files are read as text.
- Coverage uses Node's built-in `--experimental-test-coverage` through the new `test:coverage` script.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/tooling.test.ts
```

## What the Tests Cover (8 tests, components CiWorkflows and BuildTooling)

1. The pull request workflow triggers on pull requests and pushes to `main`.
2. It runs on `windows-latest`, Node 24, with a timeout of at most 20 minutes.
3. Its steps run in the required order: install, type check, lint, tests with coverage, build.
4. The audit step cannot fail the job.
5. The click-through workflow runs only on manual dispatch.
6. Dependabot covers `npm` and `github-actions`.
7. Every script the workflows call exists in `package.json`.
8. The formatter settings match the team style (indent 2, double quotes, semicolons, width 120, LF).

Error cases: small in-memory samples prove the checks catch a workflow without a build step and a workflow on a non-Windows runner.

## Expected Coverage Targets

- No coverage floor this round (team practice: report only). Build and Test reports the figure on the full suite; this unit records the first figure from `npm run test:coverage`.

## Mocking and Test Data

- The real files in the repository are the test data; error cases use in-memory strings. No network, no Electron.
