<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->
- 2026-11-29T13:40:00Z — treated CiWorkflows and ContributorDocumentation as components even though they are not app runtime code, so every FR has a component target for traceability and Units Generation can group them.
- 2026-11-29T13:40:00Z — used DQ6 and DQ7 to settle the requirements review's two Major findings (which signed-PDF actions warn; 1.0.2 drafts after upgrade) inside the design, since the owner approved requirements with them open.
- 2026-11-29T13:40:00Z — FR traceability uses one primary component per requirement; FR4.1 (all large files) and FR5.1 (comments everywhere) are cross-cutting and point at their biggest single target.

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->

## Tradeoffs
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->

## Open questions
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
