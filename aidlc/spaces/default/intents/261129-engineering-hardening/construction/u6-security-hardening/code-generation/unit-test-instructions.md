# Unit Test Instructions — u6-security-hardening (U6)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`, as in the existing suite. No new dependency.
- The five modules under test are plain TypeScript with no Electron import, so they run directly under Node.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/random-password.test.ts test/csv.test.ts test/engine-actions.test.ts test/ipc-args.test.ts test/test-hook.test.ts
```

## What the Tests Cover (about 28 tests across 5 files)

- **Owner passwords** (`test/random-password.test.ts`, 4): a fixed `Math.random` no longer decides the password (regression for R4, written first); length and alphabet; a biased byte is drawn again; a bad length is refused.
- **CSV** (`test/csv.test.ts`, 6): dangerous first characters are neutralised in both exports (regression for R9, written first); leading spaces; `-1+cmd`; plain signed numbers stay numbers; quotes and separators; ordinary text unchanged.
- **Engine actions** (`test/engine-actions.test.ts`, 7): private, inherited and unknown names are refused (regression for R5, written first); every api.ts and click-through call is allowed; the rewriting list is covered; wrong arguments are refused; main-only actions are refused for the renderer.
- **File calls** (`test/ipc-args.test.ts`, 6): absolute paths and network shares pass; empty, relative, NUL and device paths are refused (regression, written first); bytes must be a byte array; joined parts cannot leave the folder.
- **Test hook** (`test/test-hook.test.ts`, 5): a folder with the hook is reported (regression for R6, written first); a clean folder passes; a missing or empty folder is an error; `dist` checks before packaging; `e2e` scripts use the test build.

## Click-through Tests

- `npm run e2e` opens real windows and sends real mouse and keyboard input. Nobody should use the computer while it runs. Run it before the changes (baseline) and after the sandbox attempt; `npm run e2e:dist` runs on the packaged test build.

## Expected Coverage Targets

- No coverage floor this round (team practice: report only). Build and Test reports the figure on the full suite.

## Mocking and Test Data

- `Math.random` and `crypto.getRandomValues` are replaced inside single tests and restored afterwards.
- The hook checker runs on temporary folders under `test/tmp/`, removed by each test.
