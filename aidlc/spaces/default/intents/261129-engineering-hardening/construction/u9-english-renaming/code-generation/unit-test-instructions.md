# Unit Test Instructions — u9-english-renaming (U9)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`, as in the existing suite. No new dependency.
- The migration works on a small storage interface, so it runs in Node with an in-memory storage and folders under test/tmp/.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/settings-migration.test.ts test/english-names.test.ts
```

## What the Tests Cover (about 16 tests across 2 files)

- **Settings migration** (`test/settings-migration.test.ts`, about 10): a 1.0.2 profile keeps every setting and the signature; the old values stay; a new value is never replaced by an old one; the copy happens once; a deleted signature does not come back and its old copy is gone; storage that cannot be written falls back to the old name; recent files are read from the old file only when the new one is missing; clearing or removing a recent file holds in both; a damaged old file gives an empty list and is kept; every name of the table is covered.
- **English names** (`test/english-names.test.ts`, about 6): the rules of plan Step 9, each with a planted example that must be noticed.
- **Existing tests, extended:** watermark removal with the old and new names; `{date}`, `{file}`, `{type}` beside the old placeholders; the build checker with the old and new hook names.

## Click-through Tests

- `npm run e2e` and `npm run e2e:dist` open real windows and send real mouse and keyboard input. Nobody should use the computer while they run.

## Expected Coverage Targets

- No coverage floor this round (team practice: report only).

## Mocking and Test Data

- The old profile is made from the names and values 1.0.2 writes; documents are built in memory with MuPDF.
