<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->

## Tradeoffs
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->
- 2026-11-29T13:55:00Z — U4–U7 depend on U3 rather than only U2 so every bug-fix pull request lands on formatted code under the blocking style check; costs a little parallelism, avoids a formatting clash with every fix.
- 2026-11-29T13:55:00Z — U8 depends on all four bug-fix units so their regression tests exist before code moves; the DAG is honest that U4–U7 could be parallel, and the owner's one-at-a-time choice handles the shared-file clashes.
- 2026-11-29T13:55:00Z — folded the Domain Design review's open Majors into unit notes (U5 single rewriting-action list; U6 runtime allow-list with compile-time completeness check, type-only renderer import) so Code Generation picks them up.

## Open questions
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
