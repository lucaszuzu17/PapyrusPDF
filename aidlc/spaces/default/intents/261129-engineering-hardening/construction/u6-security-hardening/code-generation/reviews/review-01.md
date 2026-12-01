## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-11-30
**Iteration:** 1
**Verdict Dictated:** no

Verdict: READY

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Minor | src/shared/csv.ts > `csvCell` / src/engine/tables.ts line 119 | The app's own page separator `--- Página N ---` and any lone `-` cell (a common "empty" marker in tables) become `'--- Página 1 ---` and `'-`. This is safe but pollutes the export and turns a placeholder into text. The code summary lists it as a known gap. | Either write the app-generated separator without `csvCell`, or add a lone `-` to the plain-value exception. Re-run `test/csv.test.ts`. | New |
| R-02 | Minor | src/shared/engine-actions.ts > `render`, `ocrPages`, `exportImages`, `pageImage` | `isPositive` has no upper bound on scale or dpi, so a compromised renderer can ask for a huge raster and exhaust memory in the worker. This is only a denial of service, and the worker cannot be pushed outside the list. | Add an upper bound (for example dpi at most 1200, scale at most 16) to these checks, and confirm that PrintDialog and Thumb stay under it. | New |
| R-03 | Minor | src/shared/engine-actions.ts > `setOutline`, `shape(...)` checks | `shape` looks only at the named fields. `setOutline` takes any object list, and fields such as `editText.maxWidth` and `lineHeight` are not checked. Wrong values reach the engine and fail inside it, not at the boundary. | Check these fields too (`optional(isFiniteNumber)` and so on), or record in the guide that the check is deliberately shallow. | New |
| R-04 | Minor | package.json > `dist` script, build/check-no-test-hook.ts | The checker runs only through `npm run dist`. Running `electron-builder` directly skips it. The checker looks only at `.js`, `.cjs`, `.mjs` and `.html` files in `out/`. `files` packages only `out/**`, so the gap is small. | Add a line to docs/RELEASING saying the installer must be built only through `npm run dist`, or add the checker to a `predist` script. | New |
| R-05 | Minor | aidlc/.../code-generation/code-summary.md > Click-through Tests | The click-through run is on the unchanged baseline, which fails in 2 of 5 scenarios (`recursos`, `abas`). Compress, protect, drag and drop, and the Word and text exports were never exercised by click-through after the argument checks were added. NFR3 rests on the unit tests alone. The summary says so honestly. | Fix or retire the two failing scenarios before the first release, then run the full `npm run e2e:dist` once. No change to U6 code is needed now. | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| `node --test` on the 5 U6 test files | PASS: 29 of 29 | Matches the summary. |
| `npm run typecheck` | PASS | No new type errors. The completeness check of `ENGINE_ACTIONS` against `PdfEngine` is compile-time. |
| `npm run lint` | PASS (109 files) | No warnings. |
| Manual cross-check of every `engine("...")` call in test/e2e.mjs against `ENGINE_ACTIONS` | All present | The main-process callers (`info`, `printFiles`) are on the list. |

### Summary

U6 meets its requirements. Owner passwords use rejection sampling over `crypto.getRandomValues` (the alphabet size 57 gives a limit of 228, so there is no bias). The engine list is checked in the main process and again in the worker. It uses own-property lookups, so prototype and inherited names are refused. Main-only and private methods are excluded at compile time. The ordinary Windows drive, network share and long paths pass. `csvCell` reads the raw text, so leading spaces, tabs, carriage returns and line breaks do not hide a formula, and the signed-number exception matches digits only. The sandbox stays off with an honest reason in both guides, as ADR-005 allows. The test hook is behind `__E2E_BUILD__` and the checker runs before packaging. Only Minor findings remain.
