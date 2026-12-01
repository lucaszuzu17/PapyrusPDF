## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-11-30T00:36:46Z
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | src/main/index.ts > window-all-closed handler calling clearDrafts(recoveryDir()) | Known gap confirmed: a normal exit of any session wipes the whole recovery folder. Crash in session 1, session 2 ignores the banner and closes normally, and session 1's drafts are gone. FR6.1 is met only while session 2 is running; the data-loss path the unit exists to close is still open after a clean exit. | Make the clean-exit cleanup delete only this session's drafts (ids starting with `d_<SESSION_KEY>_`), or record it as an explicit, accepted deviation from FR6.1 before merge. | New |
| R-02 | Minor | src/renderer/src/state.tsx > restoreRecovery and dismissRecovery calling recoveryClear | Restore or Dismiss wipes the whole folder, including drafts the current session already wrote (a window of up to 45 s of unprotected work). Restored tabs are opened with `path: null` and may not be dirty, so their content has no draft until it changes again. | Delete only the ids in the restored or dismissed list (`recoveryDelete` per id), and keep restored tabs covered by auto-save. | New |
| R-03 | Minor | src/renderer/src/state.tsx > auto-save loop, `if (bytes.length > 25_000_000) return;` | A tab over 25 MB is skipped with no log or notice, and an older smaller draft of that tab stays on disk and would be offered as current. Silent skips go against the construction rule on surfacing errors. | Log a warning (or return a failed entry in the report), and delete the stale draft of that tab when it is skipped. | New |
| R-04 | Minor | src/main/recovery-store.ts > saveDraft and writeRecoveryList | The rename-over-existing-file pattern is correct on Windows (Node replaces the target), but a rename that fails (antivirus lock, EPERM) leaves a `.tmp` file and no retry. Saves run in the main thread with no await between index read and write, so index updates do not race. A corrupt index.json is ignored, which orphans the draft files. | Optionally retry the rename once, and delete the `.tmp` file on failure. | New |
| R-05 | Minor | src/main/engine-worker.ts > batchProcess, resolveOutputPath followed by writeFileSync with `flag: "wx"` | The batch cannot overwrite a source or lose another file. If a file appears between the existence check and the write, `wx` throws EEXIST, which the per-file catch records as a failure. That output is then lost for that file and not retried with the next suffix. This is rare and reported, not silent. | Retry resolveOutputPath once on EEXIST, or say plainly that this case is reported as a failed file. | New |
| R-06 | Minor | test/recovery.test.ts, test/batch-output.test.ts, test/autosave.test.ts | The tests drive the new modules directly. They would fail against the old behaviour (a `tab_<n>` id overwrites in R1, front-tab-only selection in R8, `join(outDir, name)` in R3). The wiring in state.tsx (SESSION_KEY use, currentTabs, suffix pass-through to engine-worker) is not covered by any test. | Cover the wiring through the e2e script, or accept the manual check. | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| node --test test/recovery.test.ts test/autosave.test.ts test/batch-output.test.ts | PASS: 16 tests, 0 fail | Covers R1 (two sessions, same tab number), legacy `tab_3` listing and loading, a corrupt or missing index, R8, R3 and suffix counting. NFR4 holds for 1.0.2 drafts and an existing index.json. |
| npm run typecheck | PASS (no output) | Clean. |
| npm run lint | PASS: 94 files checked | Clean. |

### Summary

The three fixes (R1 unique session ids, R8 all dirty tabs, R3 collision-free batch output) are implemented soundly, are backward compatible with 1.0.2 drafts, and are backed by tests that would fail on the old behaviour. The main concern is the known gap where a clean exit still deletes unrestored earlier-session drafts, which only partly meets FR6.1. I rate it Major, but the verdict stays READY because there is one Major and no Critical.
