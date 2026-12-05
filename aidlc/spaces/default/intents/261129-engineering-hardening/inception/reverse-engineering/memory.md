<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->
- 2026-11-29T12:10:00Z — the scan ran `npm run typecheck` and `npm test` (normally the scan runs no tests) because the owner accepted, at Approval & Handoff Q1, that the code review runs the existing tests first to set a baseline.

## Tradeoffs
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->

## Open questions
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
- 2026-11-29T12:10:00Z — the baseline is environmental only (node_modules absent: typecheck could not start; 10 of 12 test files failed on a missing mupdf package, 71 of 80 tests never ran). A functional baseline needs `npm ci` first; practices discovery or code generation should settle that.
