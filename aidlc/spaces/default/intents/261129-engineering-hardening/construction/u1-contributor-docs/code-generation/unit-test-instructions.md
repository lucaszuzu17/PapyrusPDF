# Unit Test Instructions — u1-contributor-docs (U1)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`, running the TypeScript test file directly, as the existing suite does (`package.json` `test` script). No new dependency and no new configuration file.
- The test reads files from the repository with `node:fs` and parses `package.json`; it uses no network and no Electron.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/docs.test.ts
```

## What the Tests Cover (7 tests, one component: ContributorDocumentation)

1. Every required document exists (CONTRIBUTING, docs/ARCHITECTURE, docs/RELEASING, SECURITY, CODE_OF_CONDUCT, NOTICE, the GitHub templates).
2. Each English document has a Brazilian Portuguese version, and each links to the other.
3. Each English and Portuguese pair has the same number of `##` sections.
4. Every `npm run <script>` named in the documents exists in `package.json`, except scripts marked as added by the style-tools change.
5. Error case: a sample document naming an unknown script is reported by the checker.
6. Error case: a sample pair with a missing section is reported by the checker.
7. NOTICE names every directory under `models/`.

## Expected Coverage Targets

- No coverage floor is set for this project (team practice: coverage is reported with no minimum this round). Build and Test reports the figure on the full suite.

## Mocking and Test Data

- Tests 5 and 6 use small in-memory sample strings, so they do not depend on the real documents being wrong.
- No other mocking; the real documents in the repository are the test data.
