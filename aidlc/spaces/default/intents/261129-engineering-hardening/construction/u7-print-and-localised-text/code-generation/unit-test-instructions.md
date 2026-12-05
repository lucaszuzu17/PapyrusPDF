# Unit Test Instructions — u7-print-and-localised-text (U7)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`, as in the existing suite. No new dependency.
- The modules under test have no Electron import, so they run directly under Node.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/print-layout.test.ts test/engine-language.test.ts
```

## What the Tests Cover (about 18 tests across 2 files)

- **Print layout** (`test/print-layout.test.ts`, about 8): in a mixed job every sheet is exactly the size of the page (regression for R7, written first), in scale and poster modes, in both orders; mixed paper sizes are not cut; a job with one orientation keeps today's output; a forced orientation turns nothing; N-up and booklet are unchanged; an empty list of sheets does not fail.
- **Engine language** (`test/engine-language.test.ts`, about 10): for pt, en and es, a wrong-password message, a copy label, a comment summary and a signature seal (regression for R10, written first); the CSV page separator; redaction type names through `{tipo}`; the date of `{data}`; a language change applies to an open document; an unknown language falls back; no fixed user-facing text is left in engine errors; the English seal date has no character its font cannot show.

## Click-through Tests

- `npm run e2e` and `npm run e2e:dist` open real windows and send real mouse and keyboard input. Nobody should use the computer while they run.

## Expected Coverage Targets

- No coverage floor this round (team practice: report only). Build and Test reports the figure on the full suite.

## Mocking and Test Data

- Print sheets are plain objects; documents are built in memory with MuPDF, as in the existing tests.
- A test certificate comes from the existing `generateTestPfx`.
