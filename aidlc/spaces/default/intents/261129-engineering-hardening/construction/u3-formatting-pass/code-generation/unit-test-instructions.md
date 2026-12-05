# Unit Test Instructions — u3-formatting-pass (U3)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`, as in the existing suite. No new dependency.
- This unit's own tests live in `test/tooling.test.ts` (2 new tests beside the 8 from u2).
- Because this unit touches most source files, the whole existing suite is the main proof of "no behaviour change": run it after every step, not only at the end.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/tooling.test.ts
```

## What the New Tests Cover

1. The CI lint step and the format-check step can fail the job (neither has `continue-on-error`); an in-memory sample with a report-only lint step is caught.
2. `biome.json` keeps Markdown out of formatting and keeps the correctness and accessibility rule groups on; an in-memory sample that turns one off is caught.

## Expected Coverage Targets

- No coverage floor this round (team practice). Build and Test reports the figure on the full suite; it should stay at or near the u2 figure (96.18% lines), since this unit adds no new code paths.

## Mocking and Test Data

- The real configuration files are the test data; error cases use in-memory strings. No network, no Electron.
