# Unit Test Instructions — u8-file-splits (U8)

## Framework and Configuration

- Node's built-in test runner (`node:test`) with `node:assert/strict`, as in the existing suite. No new dependency.
- The size check reads files only; it needs no build and no Electron.

## Run This Unit's Tests

Run from the workspace root:

```
node --test test/file-size.test.ts test/engine-actions.test.ts test/ipc-args.test.ts test/test-hook.test.ts test/window-security.test.ts
```

## What the Tests Cover

- **File size** (`test/file-size.test.ts`, new, about 4): no file under src/ or test/ is over 550 lines except the three translation files; the files that must be looked at are found; a long file is reported by name; the exception covers only the three translation files.
- **Safety checks that read source files** (existing): they read whole folders after the split, and still notice a violation in any file there.
- **Everything else** is proved by the existing suite, which must give the same 195 tests by name, all passing, after every split file.

## Before-and-after Comparisons

- The built stylesheet is byte for byte the same.
- Each language's keys and texts are the same.
- `PdfEngine` has the same methods with the same number of parameters.
- Every line of the old files is in a new file, or its absence is explained.

## Click-through Tests

- `npm run e2e` and `npm run e2e:dist` open real windows and send real mouse and keyboard input. Nobody should use the computer while they run: a mouse moved over the test window mixes into the gestures and can fail a run.

## Expected Coverage Targets

- No coverage floor this round (team practice: report only). Build and Test reports the figure on the full suite.

## Mocking and Test Data

- Long and short files for the size check are strings or folders under test/tmp/, removed after each test.
