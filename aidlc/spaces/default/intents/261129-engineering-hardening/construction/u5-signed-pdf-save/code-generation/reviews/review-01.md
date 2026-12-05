## Review

**Verdict:** NOT-READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-11-29
**Iteration:** 1
**Verdict Dictated:** no

Verdict: NOT-READY

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | src/engine/core.ts:1743-1746 (`signDigital`), src/engine/sign.ts:270, src/shared/signature-policy.ts `REWRITING_ACTIONS` | Adding a digital signature to an already-signed PDF is a rewriting action that is missing from the list. `signDigital` takes `peekBytes()` (default `garbage,compress,objstms`, which renumbers and repacks objects) and `signPdfBytes` saves with `compress`. The first signature is broken with no warning and no Cancel, which FR6.2 and ADR-006 forbid. The "list is complete" claim and the "every name is a real method" test do not cover it. | Add `signDigital` to `REWRITING_ACTIONS` so the renderer warns on a signed document. Better: for a signed document, sign by appending (incremental save on top of the current bytes) so earlier signatures stay valid. Add a test: sign a signed PDF, then verify the first signature. | New |
| R-02 | Minor | src/main/engine-worker.ts:~296-315 (batch processing) | Batch runs rewriting methods (rotate, delete pages, compress and others) on signed PDFs and writes the output copy with no warning. The originals stay untouched, so this is like an export, but the copies silently lose valid signatures. A failed append in batch is reported as an untranslated English message (a known gap in the code summary). | Show a one-time "signed files will lose their signatures in the copies" notice in the batch dialog, or list the signed files. Translate the batch error through i18n. | New |
| R-03 | Minor | src/engine/core.ts `undo()`/`redo()` (~906-940), `save()` | Undo and redo across a save reopen from an older snapshot. The signed flag and `appendBase` are reset by `open`, so the next save appends to the snapshot bytes, not to what is on disk. Nothing breaks, but the result is not what the person saved last, and there is no test. | Add one test for undo across a save of a signed PDF, or document the behaviour. | New |
| R-04 | Minor | src/engine/core.ts `appendedBytes()` / state.tsx:~845 (retry as rewrite) | The `INCREMENTAL_SAVE_FAILED` path (warn again and retry as rewrite) has no test. The summary admits this. The `startsWithBytes` check covers the main failure cause. | Add a test through the injectable probe, or an engine seam that forces `peekBytes` to return unrelated bytes. | New |
| R-05 | Minor | src/shared/signature-policy.ts | The list covers `deletePages` but not other changes that can break the signed range or add content (`insertFromPdf`, `addWatermark`, `addHeaderFooter`, `addBatesNumbering`, `setOutline`, `ocrPage` with rotation). They append cleanly, so signatures stay byte-valid, but the choice is not recorded. | Add a one-line comment in the policy file stating that appendable actions are deliberately left out, so the next reader knows it is on purpose. | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| `node --test test/signed-save.test.ts test/rewrite-guard.test.ts` | PASS, 13 of 13 | The two R2 regressions, the fallback test, the unsigned-as-before test, and the guard tests all pass. Happy path plus edge cases exist per file. |
| `npm run typecheck` | PASS | No new type errors. |

### Checked and found sound

- FR6.2 incremental save: `save()` appends for signed documents and checks the output starts with the opened bytes. `verifySignatures` reads the file on disk in `features.ts` and uses kept bytes otherwise.
- ADR-006 fallback: the probe, a repaired file, and a failed append all lead to a warning on every save.
- The rewriting-action list lives in `signature-policy.ts` and is read by the engine and the renderer.
- Unsigned documents keep `peekBytes()` with the old options (NFR3).
- Errors: a cancel is silent only for `RewriteCancelledError`; other errors are reported. Confirm failure or lookup failure counts as Cancel or signed, so signatures are kept when in doubt.
- Team rules: English identifiers and test titles; the new user text is in i18n (pt, en, es); no network; no new explicit `any`.

### Summary

The incremental-save design, the single rewriting-action list, the warning with Cancel, disk-based verification and the unsigned path all meet FR6.2 and ADR-006, and the 13 tests and the type check pass. The blocking gap is `signDigital`: signing an already-signed PDF rewrites the file and breaks the earlier signature with no warning, because the action is missing from the list. Batch processing of signed files, the untested failed-append path and undo across a save are minor.
