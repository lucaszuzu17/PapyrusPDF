# Unit Test Instructions — u5-signed-pdf-save (U5)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`, as in the existing suite. No new dependency.
- The engine tests run MuPDF and node-forge under Node, as `test/tier2.test.ts` already does; the test certificate comes from `generateTestPfx` in `test/fixtures.ts`.
- `src/renderer/src/rewrite-guard.ts` and `src/shared/signature-policy.ts` are pure TypeScript with no React or Electron import, so they run directly under Node.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/signed-save.test.ts test/rewrite-guard.test.ts
```

## What the Tests Cover (about 14 tests across 2 files)

- **Signed save** (`test/signed-save.test.ts`, 7): a signed PDF with a new comment saved keeps every signature valid and the file starts with the original signed bytes (regression for R2, written first); an unchanged signed file read from disk is never reported as tampered (regression, written first); a rewriting action switches the save to a full rewrite; an unsigned document saves exactly as today; every name in the rewriting-action list is a real engine method; a failed incremental probe falls back to rewrite; a signed file over 15 MB verifies as valid without passing bytes.
- **Rewrite guard** (`test/rewrite-guard.test.ts`, 6): a rewriting action on a signed document asks and Cancel stops it; Continue lets it run; an unsigned document is never asked; an appendable action on a signed document is not asked; a confirm that throws counts as Cancel; the save warning is shown only when a signed document will be rewritten.

## Expected Coverage Targets

- No coverage floor this round (team practice: report only). Build and Test reports the figure on the full suite.

## Mocking and Test Data

- Signed PDFs are made in the test with `generateTestPfx` and `signDigital`, as in `test/tier2.test.ts`; "the file on disk" is a temporary file under `test/tmp/` (ignored by git and Biome), removed by each test.
- The large-file case pads a signed PDF past 15 MB inside the test; no large fixture is committed.
- The guard tests use a plain `confirm` function that returns true, false, or throws.
