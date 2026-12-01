# Code Summary — u6-security-hardening (U6)

## Files Created or Modified

| File | Action | Requirement |
|---|---|---|
| src/shared/random-password.ts | created: owner passwords from `crypto.getRandomValues` with rejection sampling; 24 characters; length outside 16 to 127 refused | FR6.4 |
| src/shared/csv.ts | created: the one `csvCell`; neutralises dangerous first characters, keeps plain signed numbers | FR6.9 |
| src/shared/engine-actions.ts | created: `ENGINE_ACTIONS`, `EXCLUDED_ENGINE_METHODS`, argument checks, `checkEngineCall`, `isAbsoluteFilePath`; compile-time completeness; engine types only | FR6.5 |
| src/main/ipc-args.ts | created: `checkPath`, `checkBytes`, `checkJoin` | FR6.5 |
| src/main/test-hook.ts | created: the click-through hook, compiled only into the test build | FR6.6 |
| build/check-no-test-hook.ts | created: fails when a build has the hook, or the folder is missing or empty | FR6.6 |
| src/main/index.ts | modified: renderer engine calls and 9 file channels checked; test paths behind `__E2E_BUILD__` | FR6.5, FR6.6 |
| src/main/engine-worker.ts | modified: every call checked; own properties only | FR6.5 |
| src/preload/index.ts, src/renderer/src/api.ts | modified: typed from the list | FR6.5 |
| src/shared/i18n.ts | modified: 6 new keys in pt, en, es | FR6.5 |
| src/engine/core.ts, src/engine/tables.ts, src/engine/tier1.ts | modified: use the shared modules; old copies removed | FR6.4, FR6.9 |
| electron.vite.config.ts, package.json, test/run-e2e.mjs | modified: test build in `out-test/` and `dist-test/`; `dist` runs the checker before packaging | FR6.6 |
| test/e2e.mjs | modified after the review: two outdated checks repaired, one wait made tolerant, a merge step added | NFR3 |
| biome.jsonc, .gitignore | modified: ignore `out-test` and `dist-test` | FR6.6 |
| docs/ARCHITECTURE, docs/RELEASING, CONTRIBUTING (en and pt-BR) | modified | NFR5, NFR9 |
| test/random-password.test.ts (4), test/csv.test.ts (6), test/engine-actions.test.ts (8), test/ipc-args.test.ts (6), test/test-hook.test.ts (6), test/window-security.test.ts (4) | created | NFR7 |

## Regression Tests (failing before, passing after)

- **R4:** "two protected copies must not share the generated owner password": `'eeeeeeeeeeeeeeeeeeeeeeee'` twice before.
- **R9:** table export kept `=1+1`, `+cmd`, `-cmd`, `@SUM(A1)` as they were before.
- **R5, engine calls:** `"serialize" must be refused`, actual false (against a copy of the old dispatch rule).
- **R5, file calls:** empty, relative, `C:file.pdf` and device paths were accepted (against a copy of the old handlers).
- **R6:** "src/main/index.ts must not name PAPIRO_E2E" and "dist must run the check before packaging" failed before; the checker reported `main\index.js: PAPIRO_E2E` in the old build.

- **Found after the review (a defect this unit added):** the call checks refused position -1 (the end) in `insertFromPdf` and `insertImages`, so merging files and dropping images on an open document failed. The new test failed with "insertFromPdf at -1" and passes after `isInsertPosition`. Every other renderer and main-process call was read against its check; no other mismatch was found.

## Repair of the Click-through Tests (after the review, asked by the person)

- `recursos`: the script used three old labels ("Comprimir", "Comprimir PDF", "Comprimir e salvar…"); it now uses the current ones. Past that point it exposed the -1 defect above.
- `abas`: not an app defect. The last pair of pages cannot reach the top of a 1080-pixel-high screen (scroll 451 of a maximum 451); the check now expects the pair's position or the end of the document, and first checks that the pair starts elsewhere.
- The "recent page" wait is now up to 10 s instead of a fixed 1.2 s, after one miss. One run failed with "página 3 renderizada"; every later run of the scenario passed, and the cause is not known.
- Result: `npm run e2e:dist` passed all 5 scenarios three times in a row on the packaged test build (lead's runs). Not reviewed again.

## Click-through Tests (during the unit, before the repair)

| Scenario | Before the unit | Sandbox attempt on (`npm run e2e`) | Final code, sandbox off (`npm run e2e:dist`) |
|---|---|---|---|
| amostra, formulario, escaneado | pass | pass | pass |
| recursos | fail: button "Comprimir" not found | same failure | same failure |
| abas | fail: right arrow does not go to the next page pair | same failure | same failure |

- `recursos`: the script looks for "Comprimir"; the command label was already "Otimizar" in the last commit, so this predates the whole review.
- `abas`: not diagnosed. "Before the unit" means before U6, with U1 to U5 already in place, so it is not known whether an earlier unit caused it.

## Sandbox Outcome (ADR-005)

On, after the review, when the person asked to try it again. The first attempt stayed off because the click-through baseline failed.

- `electron.vite.config.ts` builds the preload as `preload/index.cjs`; the main window has `sandbox: true`. test/window-security.test.ts (4 tests; 2 failed before the change) and a check in test/e2e.mjs, from the running process: sandboxed, integrity level untrusted.
- All 5 scenarios passed on the packaged test build in four runs in a row, and once from source.
- Before that, one packaged run in three failed in `escaneado`. Cause: the script pressed Enter without waiting for the typed text. With that script, Enter reached an empty search box in 6 of 30 runs with the sandbox on and 4 of 30 with it off, so the sandbox is not the cause. Every typing step now waits; 25 of 25 runs passed (2 of 25 failed before).
- Not reviewed again. The published (non-test) build was not launched by hand.

## Test Coverage Summary

- Unit-scoped command: 29 tests, 29 pass (developer's run); 30 after the repair, 34 with the sandbox.
- Whole suite: 166 tests (132 + 34), 166 pass (lead's run with the sandbox on). Coverage 95.15% lines, 78.61% branches, 93.18% functions (developer's run). engine-actions, csv, random-password and ipc-args 100% lines; check-no-test-hook 66.67%; test-hook.ts has no coverage row.
- `typecheck`, `lint`, `format:check`, `build` clean, and the hook checker passes on `out/` (lead's run).
- The developer launched the published build with `PAPIRO_E2E` set: the outside script did not run; on the test build it did.

## Tests Written but Not Executed

- None. After the repair, compress, protect and unprotect, drag and drop, second instance, Word and text export, watermark removal and merge are exercised by click-through.

## Deviations from the Plan

- 29 tests instead of about 28.
- The main process runs the full call check on renderer requests, not only the main-only check, and refuses a malformed tab number.
- `\\?\` paths are refused except the drive and UNC forms; `exportImages` refuses a base name with folder separators.
- The sandbox attempt was run although the failed baseline already decided its outcome. The final click-through run was on the packaged build, so `npm run e2e` was not run again after the sandbox was set back to off.

## Known Gaps (follow-ups)

- The click-through tests pass again, so they no longer block a release.
- `.gitignore` is the person's file; it was changed as the approved plan named, to ignore the test build folders.
- README lines 121 and 248 still name `dist\win-unpacked` for `e2e:dist` (U10).
- The "Signed PDFs" row of the architecture guide is out of date after U5 (U10).
- File calls are checked for shape, not limited to files the person picked (recorded in the guide).
- Review (READY, Minor, not fixed): no upper limit on scale or dpi in `render`, `ocrPages`, `exportImages` and `pageImage`; `shape` checks only named fields and `setOutline` takes any object list; the hook checker runs only through `npm run dist`, so a direct `electron-builder` run skips it.
- The app's own CSV page separator becomes `'--- Página 1 ---`, and a lone `-` becomes `'-`.
- The coverage run hung once in three full runs, with test/ocr-neural.test.ts idle; cause unknown.
- `dist-test/` (about 722 MB, ignored by git) is left on disk.
