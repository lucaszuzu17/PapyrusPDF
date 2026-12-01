# Unit Test Instructions — u4-recovery-and-batch-safety (U4)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`, as in the existing suite. No new dependency.
- The three modules under test are pure TypeScript with no Electron or React import, so they run directly under Node.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/recovery.test.ts test/autosave.test.ts test/batch-output.test.ts
```

## What the Tests Cover (18 tests across 3 components)

- **RecoveryStore** (`test/recovery.test.ts`, 6): a new session never overwrites an earlier session's draft (regression for R1, written first); draft ids differ across sessions for the same tab; a 1.0.2 `tab_<n>` draft is listed as legacy and loads; a missing or corrupt index gives an empty list; an entry with a missing file is skipped; deleting removes only that draft.
- **Auto-save selection** (`test/autosave.test.ts`, 4): a background tab with unsaved changes is included (regression for R8, written first); a clean tab is skipped; no tabs gives nothing; one tab's failed save does not stop the others.
- **Batch output naming** (`test/batch-output.test.ts`, 5 + i18n check folded in): an original in the output folder is never overwritten (regression for R3, written first); two same-named sources get different outputs; dots and spaces in names keep the stem; suffix counting continues past existing processed files; the suffix word exists in pt, en and es.

## Expected Coverage Targets

- No coverage floor this round (team practice: report only). Build and Test reports the figure on the full suite.

## Mocking and Test Data

- Recovery tests use a temporary folder under `test/tmp/` (already ignored by git and Biome) created and removed by each test.
- Batch naming uses an injected `exists` function and a set of names produced in the same run; no real files are needed.
- Auto-save selection uses plain tab objects; a failing save is a function that throws.
