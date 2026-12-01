# Code Summary — u5-signed-pdf-save (U5)

## Files Created or Modified

| File | Action | Requirement |
|---|---|---|
| src/shared/signature-policy.ts | created: `REWRITING_ACTIONS` (the one list of actions that rewrite the open document), `COPY_ONLY_ACTIONS` (`exportCompressed`, `exportOptimized`: rewrite only the returned copy), `isRewritingAction()`, `rewritesOpenDocument()`; no imports, read by engine and renderer | FR6.2 |
| src/renderer/src/rewrite-guard.ts | created: `guardEngineCall(method, signed, confirm)`, `shouldWarnBeforeSave(signed, mode)`, `RewriteCancelledError`, `isRewriteCancelled()` | FR6.2 |
| src/engine/sign.ts | modified: signature walk shared as `forEachSignatureValue()`; new `documentHasSignatures(doc)` | FR6.2 |
| src/engine/types.ts | modified: `DocInfo.signed`, `DocInfo.saveMode`; `SaveMode = "normal" \| "incremental" \| "rewrite"` | FR6.2 |
| src/engine/core.ts | modified: one-time `probeIncrementalSave()` (injectable for tests); `hasSignatures()`, `saveMode()`; rewriting methods set `needsFullRewrite` on signed documents (restored if the action throws); `save()` appends incrementally for signed documents with no rewriting action and checks the output starts with the opened bytes; unsigned documents save exactly as before; signed documents keep their opened or last-saved bytes at any size, and `verifySignatures()` without bytes uses them | FR6.2, NFR3 |
| src/renderer/src/api.ts | modified: every engine call goes through `guardEngineCall`; `setRewriteConfirm`, `hasSignatures`, `saveMode` | FR6.2 |
| src/renderer/src/state.tsx | modified: confirm dialog (Continue / Cancel) registered; a cancel is silent in `task()`; Save and Save As warn first when `shouldWarnBeforeSave`; a failed append warns again and retries as a rewrite | FR6.2 |
| src/renderer/src/features.ts | modified: `verifySignatures` reads the tab's file from disk and passes the bytes | FR6.2 |
| src/shared/i18n.ts | modified: `sig.rewriteTitle`, `sig.rewriteActionMsg`, `sig.rewriteSaveMsg`, `sig.rewriteContinue` in pt, en, es | FR6.2 |
| package.json | modified: the two test files added to `test` and `test:coverage` | — |
| test/signed-save.test.ts (9), test/rewrite-guard.test.ts (6) | created | FR6.2, NFR7 |

## Key Implementation Decisions

- The `mupdf` build supports incremental save: a probe on a signed PDF with a new comment gave output starting byte for byte with the signed bytes and a `valid` signature. The ADR-006 fallback (warn on every save) runs only when the probe fails, the file was repaired on open, or an append attempt fails.
- `normalizePageSizes` was added to the rewriting list (it rewraps page content and resets page boxes, like `cropPages`).
- `exportCompressed` / `exportOptimized` still warn in the renderer, but they leave the open document's next save incremental, because only the copy is rewritten. `exportProtected` / `exportUnprotected` reopen from rewritten bytes and keep the flag.
- `redactByPatterns` warns when redaction marking starts.

## Regression Tests (failing before, passing after)

- **R2 (a)** "saving a signed PDF with a new comment keeps every signature valid and appends the changes": before the fix, `signature … must stay valid: 'invalid' !== 'valid'`; passes after.
- **R2 (b)** "an unchanged signed PDF saved and read back from disk is not reported as tampered": before the fix, `'invalid' !== 'valid'`; passes after.

## Fix After Review (review verdict: NOT-READY, 1 Major; the review was not repeated)

- **Major, fixed by the lead:** signing an already signed PDF repacked the file and broke the earlier signature, with no warning. `signDigital` now appends the new signature (`signPdfBytes(..., append = true)`) when `saveMode()` is `"incremental"`, and checks the output starts with the bytes it appended to. When a signed document can no longer be appended to, `signWithA1` in src/renderer/src/features.ts warns with Continue / Cancel before anything else; a failed lookup also warns.
- Regression test written first: "signing an already signed PDF appends the new signature and keeps the first one valid" failed before the fix (`the second signature is appended after the first signed bytes`), passes after. One more test covers signing after a rewriting action; it passed before the fix as well.

## Test Coverage Summary

- Unit-scoped `node --test test/signed-save.test.ts test/rewrite-guard.test.ts`: 15 tests, 15 pass.
- Whole suite `npm run test:coverage`: 132 tests (117 + 15), 132 pass, 0 fail. Coverage 95.02% lines, 76.88% branches, 92.71% functions. signature-policy.ts and rewrite-guard.ts 100% lines; core.ts 93.61%; sign.ts 96.31%.
- `npm run typecheck`, `npm run lint`, `npm run format:check` clean; `npm run build` succeeds.

## Tests Written but Not Executed

- None. The renderer flows (dialog, Cancel, save warning, save retry, reading the file on disk for verification) are covered only through the pure guard and save decisions; the click-through tests (`npm run e2e`) were not run.

## Deviations from the Plan

- Planned about 14 tests; 15 were written (9 + 6), two of them after the review.
- Signing was to stay unchanged (plan, Boundaries); `signDigital` and `signPdfBytes` gained an append path because the review showed that signing again broke the earlier signature.
- `normalizePageSizes` added to the list and `COPY_ONLY_ACTIONS` introduced (see decisions).
- Test (g) (signed file over 15 MB) was written after the fix, as planned in Step 6, so it has no recorded failure on the old code.

## Known Gaps (follow-ups)

- The path where one append fails (`INCREMENTAL_SAVE_FAILED`) has no test; no natural way was found to make MuPDF fail after the probe passed. In batch processing that file is reported as failed with an untranslated English message.
- The new warning before signing in `signWithA1` has no test of its own (it uses the tested `shouldWarnBeforeSave`). If appending a signature fails, the person sees the same untranslated message.
- Batch processing runs rewriting actions on signed files with no notice that the copies lose their signatures (review, Minor).
- Undo across a save of a signed PDF reopens an older snapshot, so the next save appends to those bytes instead of what is on disk; no test (review, Minor).
- The policy file does not say why appendable actions such as `insertFromPdf`, `addWatermark` and `ocrPage` are left out (review, Minor).
- After Ctrl+Z of a rewriting action the next save still rewrites (cautious).
- A file already rewritten keeps its signature fields, so it still counts as signed (later actions still warn; harmless).
- OCR (`ocrPages`) is not in the list; it mostly appends invisible text but can rotate a sideways page.
- Not checked in the running app.
