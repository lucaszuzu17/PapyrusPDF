# Unit Test Instructions — u10-docs-refresh (U10)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`. No new dependency.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/docs.test.ts
```

## What the Tests Cover

- Existing: the documents exist, link to their translations, have the same number of sections, and name only scripts that exist; NOTICE covers the models.
- New (about 3): files and folders named in the documents exist; the command tables match package.json; both language versions have the same subsections and command table. Each has planted problems that must be noticed.

## Newcomer's Set-up

- Plan Step 7: the steps of CONTRIBUTING run in a clean copy under `dist/u10-work/onboarding/`.

## Expected Coverage Targets

- No coverage floor this round (team practice: report only).

## Mocking and Test Data

- Planted problems are short Markdown strings in the test.
