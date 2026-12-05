# Code Summary — u10-docs-refresh (U10)

## Files Created or Modified

| File | What changed | Requirement |
|---|---|---|
| README.md | development and architecture parts in both languages (commands as in package.json, test build, tree by folder, no test count; "Arquitetura" added to the Portuguese part); the two sentences on signature verification, which claimed the certificate's dates are checked | FR1.4 |
| CONTRIBUTING.md, CONTRIBUTING.pt-BR.md | style tools as they are; what fails a change; test times; click-through advice; set-up fixes | FR1.1, FR1.9 |
| docs/ARCHITECTURE.md, pt-BR | checked against the code; signed saves, recovery, batch names; new "Known gaps" | FR1.2, FR1.9 |
| docs/RELEASING.md, pt-BR | version also in package-lock.json and README; click-through tests need a Windows in Portuguese | FR1.3, FR1.9 |
| SECURITY.md, pt-BR; .github/pull_request_template.md | the hook is only in the test build; lint, format and build in the checklist | FR1.9 |
| test/docs.test.ts | 4 new tests (11 in all): paths named exist, command tables, subsections, planted problems; the excuse for future scripts removed | FR1.4, FR1.9 |

## Repair of Restored Drafts (found while checking the documents; by the lead)

- **Bug (from before this work):** a recovery draft restored after a crash opened as a document with no unsaved changes and its draft was deleted, so closing it lost the work with no warning. Drafts that could not be opened, or whose password was not given, were deleted too.
- **Failing first:** test/restore-drafts.test.ts failed 5 of 6 on the old behaviour; 6 of 6 after.
- **Fix:** src/renderer/src/restore-drafts.ts, used by state/use-recovery.ts. The document opens with unsaved changes (`markModified`), is saved at once as a draft of the new session, and only then the old draft is removed; a draft that was not opened stays and is still offered. The click-through build has crash recovery switched off, so the restore button itself was not clicked; the steps and the wiring are tested in Node.
- Header comments of src/engine/sign.ts and comment-summary.ts corrected (comments only).

## Repair of Signed Saves (after the review, from its Major finding; by the lead; reviewed in review 2)

- **Found by the review:** a recovery draft of a signed PDF was a rewritten copy, so a restored one had lost its signatures with no warning.
- **Found while checking it (Critical, introduced in U5, never released):** MuPDF counts changes as written once a document's bytes are written for anything. Change a signed PDF, let the 45-second auto-save, an export, a space audit or a signed copy run, then save: the change was left out of the file, silently.
- **Failing first:** test/signed-drafts.test.ts, 11 of 11 failed. `draftBytes` did not exist yet, so 7 of them failed for that reason; the loss itself was shown on the old code by a separate run (`peekBytes`, a compressed copy and an incremental read before the save each lost the note).
- **Fix:** src/engine/append-changes.ts copies the changed objects into a copy of the original bytes; the copy is written, read back and compared with the open document, and an unfaithful copy is refused (then the next save rewrites, with the warning). src/engine/topics/save.ts (`peekBytes`, new `draftBytes`), optimize.ts, core.ts, engine-actions.ts, api.ts and use-recovery.ts use it. Tried on 23 sample files, signed and changed: signatures valid and the note present in 21; the other two are the fault below.
- **Found on the way (from before this work):** a signed file over about 16 MB could be reported as changed after it was signed, because positions were read as 32-bit floats (src/engine/sign-verify.ts). Regression test first (failed at 17,000,001 bytes), then fixed.

## Repair After Review 2 (asked for by the person; by the lead)

Review 2 found no loss and no false "valid" in the two repairs, and two Major problems next to them. Both were reproduced by tests that failed first.

- **Undo and redo across a save of a signed PDF:** the document was put aside as a rewritten copy, so undo, redo and save broke the signature with no warning. It is now put aside in its appended form; one that must be rewritten is remembered as such, so the warning comes (src/engine/topics/save.ts, context.ts). 3 tests in test/signed-save.test.ts.
- **False "valid" (from before this work):** a signature whose /ByteRange left out more than its own /Contents was reported as valid, even after the part left out was changed. Such a range is now invalid, with its own message in the three languages (src/engine/sign-verify.ts, engine.verifyBadRange). 9 tests in test/signature-range.test.ts, 7 of them failed before.
- **Minor, done:** ranges with numbers that are not whole, or more than four of them, are refused (same change).
- **Minor, left:** drafts of signed files over 25 MB are prepared and dropped (in Known gaps of docs/ARCHITECTURE.md); MuPDF prints warnings to the console after an undo, with the right file saved; `holdsAllOf` does not notice an object removed with `deleteObject`, which the app never calls.
- **Found on the way:** the new test file was not in package.json, so it did not run. A test in test/tooling.test.ts now fails when a test file is missing from either list.
- This repair was not reviewed again.

## Newcomer's Set-up (D1)

- In a clean copy (274 files): `npm ci` 11 s, type check, 224 of 224 tests, lint, format check and build passed. What the guide missed was added (warnings to expect, 1.2 GB of disk, internet for the first install, the profile `npm run dev` uses).
- Not tried: `git clone`, and `npm run dev` (it would use the person's own profile); both are left for the person.

## Test Coverage Summary

- Unit-scoped command: 11 of 11 (developer). Whole suite: 242 tests (220 + 4 + 6 + 12), 242 pass; type check, lint, format check, build and hook checker clean; `npm run e2e` 5 of 5 before the repair of signed saves and `npm run e2e:dist` 5 of 5 after it (lead's runs).
- Coverage (developer, before the edits): 94.66% lines, 81.05% branches, 92.53% functions.

## Tests Written but Not Executed

- None.

## Deviations from the Plan

- Documents only was the boundary; the repair above, two comments and package.json (test lists) are outside it, because a document would otherwise describe a known loss of work.
- The README sentence on verification is outside the planned parts; it was false.
- 4 new tests instead of about 3.

## Known Gaps (follow-ups)

- Click-through tests click Portuguese labels and follow the Windows language, so the manual GitHub workflow would fail on GitHub's English machines (handled in the CI Pipeline step).
- The hint for header and footer shows only the Portuguese placeholders in all languages.
- The others are in "Known gaps" of docs/ARCHITECTURE.md.
