## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-11-30
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Minor | src/main/recents-store.ts > removeRecent, saveRecents | The code summary says clearing or shortening the recent list also shortens the old file `recentes.json`. Only remove and clear do this. When the list is cut to 12 on add, the dropped entries stay in `recentes.json`. They are never read while `recent-files.json` exists, so nothing comes back for the user. | Reword the summary to "removing or clearing", or also trim the old file when the list is cut to 12. | New |
| R-02 | Minor | src/shared/settings-migration.ts > createSettings.migrate and MIGRATION_MARK | A setting is copied once. If a user goes back to 1.0.2, changes a setting or draws a new signature there, and then upgrades again, the new value is not picked up, because the mark says it was already copied. No data is lost, since the old value stays on disk. | Record this as a known limit in ARCHITECTURE, or accept it. | New |
| R-03 | Minor | src/engine/topics/decorate.ts > addHeaderFooter; src/engine/topics/annotations.ts line 130 | Literal text `{date}`, `{file}` or `{type}` typed by a user is now replaced. Before this Unit it stayed as typed. Old placeholders behave as before, and FR5.7 asks for the new names. | None needed. Optionally mention it in the CHANGELOG. | New |
| R-04 | Minor | code-summary.md, Known Gaps | The aria-label "Acesso rápido", the paper labels in print-types.ts and the English hint without `{date}` and `{file}` are Portuguese or old-style text outside the dictionaries. | Already listed as follow-ups. Keep them on the U10 list. | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| Comparison against dist/u9-work/before | Done by reading and diffing. Dictionary values are identical in pt, en and es; only the 10 stamp key names changed, and no old stamp key is left in src or test. | Screen texts are unchanged. |
| Producer and consumer of renamed values | Compression, paper, image page, colours, stamp ids and the `engine-actions.ts` argument checks all use the new names. | No value was renamed on one side only. |
| Test count and assertion count per file | Tests went from 199 to 220. No file has fewer assertions than before. | No test became weaker. |
| Test hook and its checker | PAPYRUS_E2E is read; PAPIRO_E2E no longer starts the hook but is still a sign in `check-no-test-hook.ts`, and `test-hook.test.ts` covers it. | The shipped build is still checked for both names. |
| Test commands, coverage, click-through | Not run, as instructed. I rely on the developer's and the lead's recorded results. | Not independently verified. |

### Summary

I found no way for a 1.0.2 user to lose data or to get deleted data back. `migrateSettings()` runs before any hook reads a setting, and no module reads localStorage at load time. The old signature copy is removed together with the new one. The recent files fall back to the old file only while the new one does not exist. Old watermark names (`PapiroGS`), old print leftovers and the old OCR-models variable are still recognised. Only minor wording and edge-case findings remain.
