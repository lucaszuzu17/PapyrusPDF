# Decision Log — Ideation

Decisions made during Ideation, each with where it was made. Inputs: `ideation/intent-capture/intent-statement.md`, `ideation/intent-capture/stakeholder-map.md`, `ideation/scope-definition/scope-document.md`, `ideation/scope-definition/intent-backlog.md`.

| # | Decision | Made in | Source |
|---|----------|---------|--------|
| DL-01 | Run a tailored plan (based on `bugfix`, 11 stages) covering intent, scope, code review, practices, requirements, design, units, build, test and CI; no market, mockup or deployment stages | Plan approval | Workflow plan |
| DL-02 | Focus on three kinds of work in order: documentation, automatic checks, code clean-up | Intent Capture | intent-capture Q9 |
| DL-03 | Done means a newcomer can onboard from the docs, every PR is checked automatically, and the app still works as before | Intent Capture | intent-capture Q10 |
| DL-04 | Goal is to share the project more widely and attract contributors | Intent Capture | intent-capture Q4 |
| DL-05 | The owner is the only decision-maker; progress is tracked as GitHub issues or PRs | Intent Capture | intent-capture Q5, Q6 |
| DL-06 | Documentation is written in English and Brazilian Portuguese | Intent Capture | intent-capture Q7 |
| DL-07 | Changing the language of things in the project is allowed when needed | Intent Capture | intent-capture Q12 |
| DL-08 | All three kinds of work are must-haves for the round to count | Scope Definition | scope-definition Q1 |
| DL-09 | Documentation is for developers who want to contribute | Scope Definition | scope-definition Q2 |
| DL-10 | "Language change" means renaming Portuguese code names and comments to English | Scope Definition | scope-definition Q3 |
| DL-11 | "Works as before" covers today's app; anything new comes with its own tests | Scope Definition | scope-definition Q4 |
| DL-12 | Clean-up is done when the style checker reports no warnings and very large files are split | Scope Definition | scope-definition Q5 |
| DL-13 | No new features this round; keep an ideas list and fix real bugs the review finds | Scope Definition | scope-definition Q6 |
| DL-14 | No deadline | Scope Definition | scope-definition Q7 |
| DL-15 | Accept the three main risks with their handling, including English as the main docs version | Approval & Handoff | approval-handoff Q1 |
| DL-16 | The AI assistant does the work; the owner approves each stage and code plan | Approval & Handoff | approval-handoff Q2 |
| DL-17 | The product review's six open findings on the intent statement were accepted as risk at its gate; DL-09 to DL-12 later settle four of them | Intent Capture gate; Scope Definition | intent-capture gate |

## Assumptions & Open Questions

- The existing test suite's current state is recorded at the start of the code review. [assumption]
