<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->

## Tradeoffs
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->
- 2026-11-29T13:20:00Z — FR6.6 (disable the env-var E2E hook in the installed app) conflicts with the release smoke test `npm run e2e:dist`, which uses that hook; kept both as requirements and left the mechanism to Domain Design instead of dropping either.
- 2026-11-29T13:20:00Z — FR6.5 renderer sandbox: made it conditional on no behaviour change, since the preload may rely on Node APIs; the decision and its reason go into the architecture guide.

## Open questions
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
