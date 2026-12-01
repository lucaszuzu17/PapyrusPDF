# Test Results

Run on 2026-12-01, Windows 11, Node 24.22.3, on the assembled working tree (nothing is committed). All runs below are the lead's.

## Build

| Command | Exit | Output |
|---|---|---|
| `npm ci` | 0 | warnings only |
| `npm run typecheck` | 0 | clean |
| `npm run lint` | 0 | 248 files, no finding |
| `npm run format:check` | 0 | 232 files, no finding |
| `npm run build` | 0 | 7 bundles |
| `node build/check-no-test-hook.ts` | 0 | No test hook in `out` |
| `npm run dist:e2e` | 0 | dist-test/win-unpacked |

`npm run dist` (the installer) was not run in this stage; it is a release step.

## Tests

| Command | Total | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|
| `npm test` (whole suite, 10 s) | 242 | 242 | 0 | 0 |
| `npm run test:coverage` (one run, did not hang) | 242 | 242 | 0 | 0 |
| U1, U10: `node --test test/docs.test.ts` | 11 | 11 | 0 | 0 |
| U2, U3: `node --test test/tooling.test.ts` | 10 | 10 | 0 | 0 |
| U4: recovery, autosave, batch-output | 20 | 20 | 0 | 0 |
| U5: signed-save, rewrite-guard | 15 | 15 | 0 | 0 |
| U6: random-password, csv, engine-actions, ipc-args, test-hook | 30 | 30 | 0 | 0 |
| U7: print-layout, engine-language | 23 | 23 | 0 | 0 |
| U8: file-size, engine-actions, ipc-args, test-hook, window-security | 28 | 28 | 0 | 0 |
| U9: settings-migration, english-names | 17 | 17 | 0 | 0 |
| `npm run e2e` (real Electron window, 5 scenarios) | 5 | 5 | 0 | 0 |
| `npm run e2e:dist` (packaged test build, 5 scenarios) | 5 | 5 | 0 | 0 |

U7's command gives 23 of its 29 tests: U8 moved six of them to test/engine-language-documents.test.ts, which the whole suite runs.

## Coverage

- All files: 94.79% lines, 81.97% branches, 92.92% functions (baseline of this work: no measure existed).
- New since the last Unit: append-changes.ts 99.11% lines, save.ts 97.63%, restore-drafts.ts 100%.

## Security Audit

- `npm audit`: 6 moderate, none high or critical; all in the packaging tools (electron-builder), not in the app. Not fixed: the offered fix is a breaking change of those tools.

## Failures in this Stage

- None.

## Faults Found and Fixed Just Before this Stage

Found while checking U10 and fixed with a regression test first (see U10's code-summary.md):

1. **Critical, from U5:** a change to a signed PDF was left out of the save when an auto-save, export or audit ran between them.
2. **High, from before this work:** a restored recovery draft could be lost with no warning.
3. **Medium, from before this work:** a signed file over about 16 MB could be reported as changed after it was signed.

Fixes 1 and 3 have had no independent review; fix 2 was reviewed.

## Known Instabilities (cause unknown)

- `npm run test:coverage` sometimes hangs in test/ocr-neural.test.ts while the computer is busy (seen before and after this work).
- The paragraph editor did not open in 3 click-through runs during U7 and U8; 16 scripted attempts did not reproduce it, and it has not happened since.

## Target Verification Matrix

The final matrix is in build-and-test-summary.md.
