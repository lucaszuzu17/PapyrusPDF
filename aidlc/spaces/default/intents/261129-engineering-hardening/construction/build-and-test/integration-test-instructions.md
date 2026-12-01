# Integration Test Instructions

## Framework and Set-up

- Node's built-in runner (`node:test`) on the `.ts` files, for the boundaries that need no window.
- The real Electron app with real mouse and keyboard input (`test/run-e2e.mjs`), for the whole app. Chromium is the app's own engine, so this is end-to-end evidence. It needs a Windows in Portuguese and nobody using the mouse.

## Boundaries and Their Tests

| Boundary | Tests |
|---|---|
| Renderer to main and worker (allowed actions, arguments) | test/engine-actions.test.ts, test/ipc-args.test.ts |
| Worker to engine (language, batch, files) | test/engine-language.test.ts, test/engine-language-documents.test.ts, test/batch-output.test.ts |
| Engine to MuPDF: signed saves, drafts and exports | test/signed-save.test.ts, test/signed-drafts.test.ts |
| Profile of 1.0.2 to the new names | test/settings-migration.test.ts, test/recovery.test.ts, the features scenario |
| Published build without the test hook | build/check-no-test-hook.ts, test/test-hook.test.ts |
| Windows sandbox | test/window-security.test.ts, the main scenario |
| Print | test/print-layout.test.ts, the features scenario (into a PDF; no printer) |

## Run

```
npm test
npm run e2e
npm run dist:e2e
npm run e2e:dist
```

## Coverage Target

- None this round (team practice Q5: report only). `npm run test:coverage` reports it.

## Test Data

- Documents are built in memory or by `npm run fixtures`; temporary files go to test/tmp/ (git-ignored). The click-through tests use a profile of their own in the temporary folder.
