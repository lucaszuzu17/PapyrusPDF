## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-01
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | src/renderer/src/state/use-recovery.ts > restoreRecovery, with src/engine/topics/save.ts > peekBytes and src/engine/topics/document.ts > saveMode | A restored draft of a signed document keeps its signature marks but not its signature. The auto-save draft comes from `peekBytes`, which writes with `garbage,compress,objstms`, a full rewrite, so the signed byte range no longer matches. On restore the engine opens those bytes, finds the signature dictionaries (signed is true) and takes the draft bytes as the base for appending, so the save mode is `incremental` (when the append check passes), not `rewrite`. `markModified` only sets the modified flag and does not change the save mode. So no rewrite warning is shown, the save appends to the already rewritten bytes, and the file is still treated as signed although its signatures are broken. This was read from the code, not run. | Make a draft of a signed document keep the signatures or say they are gone: either save the draft with the incremental options, or mark a draft of a signed tab so that restoring it sets the save mode to `rewrite` (warning before the save) and the signed state is cleared or shown as broken. Add a regression test with a signed fixture. If this is left for later, record it as a row under "Known gaps" in docs/ARCHITECTURE.md and docs/ARCHITECTURE.pt-BR.md. | New |
| R-02 | Minor | docs/ARCHITECTURE.md and docs/ARCHITECTURE.pt-BR.md > Main flows > Crash recovery | The text says the draft is read with `peekBytes`, "which changes nothing", and the "Save a signed PDF" flow says signatures stay valid. Neither says that a draft of a signed document is a rewritten copy without valid signatures. | Add one sentence to both languages saying that a draft of a signed document is a rewritten copy whose signatures are not valid, and what restoring it does. | New |
| R-03 | Minor | src/renderer/src/restore-drafts.ts > restoreDrafts, between saveAgain and remove | If `remove` fails or the app is closed or crashes between the two steps, the next start offers the old draft and the new one: a duplicate. Nothing is lost. | Accept it and note it under "Known gaps", or hide an offered draft that matches another by name and size. | New |
| R-04 | Minor | src/renderer/src/state/use-recovery.ts > restoreRecovery and the 45 s auto-save | The restored tab is opened with `path: null`, so the first auto-save overwrites the draft's `origPath` with null. No code reads `origPath` today, so nothing is lost now. | Pass the draft's `origPath` along with the tab, or note that `origPath` is not kept. | New |
| R-05 | Minor | src/renderer/src/state/use-recovery.ts > restoreRecovery (open, then saveAgain) | If the person closes the restored tab between its opening and `saveAgain`, a draft is written for a tab that is gone. It stays until a clean exit. The window is narrow. | Check that the tab is still open before `saveAgain`, or accept it. | New |
| R-06 | Minor | docs/ARCHITECTURE.md and docs/ARCHITECTURE.pt-BR.md > Known gaps, row "Recovery drafts" | The row says a tab larger than 25 MB gets no draft and the person is not told. A restored draft over 25 MB is re-saved once on restore, but later edits are not auto-saved. The row is true but incomplete. | Add that case to the row in both languages. | New |
| R-07 | Minor | test/restore-drafts.test.ts > last test | The wiring check is a regular expression on source text. It breaks when the code is reformatted and cannot show behaviour. The pure steps are covered (happy path, load, open and give-up failures, missing file, failed `saveAgain`, no drafts). | Keep it, but add a test of the signed case when the Major finding is fixed. | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| none run | The brief forbids running tests, the app and coverage | Everything above was read from the code and the documents. Nothing was executed. |

### Summary

The repair of restored drafts is sound for loss and duplication: an old draft is removed only after the document is open and saved again, and one that could not be opened stays on disk and is offered again. One path still breaks a signed document silently: a restored draft of a signed document is a rewritten copy, and saving it shows no warning. With one Major finding and the rest Minor, the verdict is READY. The documents agree with each other and with the code on every statement I could check.

**What I read.**
- The record: code-summary.md.
- The code: restore-drafts.ts, use-recovery.ts, use-file-actions.ts, use-tasks.ts, use-tabs.ts (closing a tab and `loaded`), autosave.ts, recovery-ids.ts, recovery-store.ts, topics/save.ts, topics/document.ts (`saveMode`, `markModified`, `adopt`), context.ts and save-options.ts (by search).
- The tests: test/restore-drafts.test.ts.
- The documents, in full: CONTRIBUTING.md and CONTRIBUTING.pt-BR.md, docs/ARCHITECTURE.md and docs/ARCHITECTURE.pt-BR.md, docs/RELEASING.md and docs/RELEASING.pt-BR.md, SECURITY.md and SECURITY.pt-BR.md.
- Checked against the code and the package or workflow files: the script names in package.json, the CI job name and timeout, the file-size limit (550), the i18n folder, the batch suffix, the IPC channel names, and the signature date claim in sign-verify.ts. The English and Portuguese versions of every document I read agree in sections and content, and the Portuguese reads naturally.

**What I did not read or check.**
- The plan, unit-test-instructions, source-manifest and traceability files of the Unit.
- The requirements FR1.1 to FR1.4, FR1.9, NFR4 and NFR9.
- The README body outside its Development, Architecture and Known Limitations parts, and the README only by search in those parts, not line by line. I did compare the two command tables there, which match.
- test/docs.test.ts.
- The channel names `open-dialog`, `convert-to-pdf` and `is-e2e` appear in main as expected. I did not trace every channel in the IPC table, nor the claims about the window, print and OCR flows.
