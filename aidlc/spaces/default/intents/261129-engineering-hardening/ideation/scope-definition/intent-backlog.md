# Intent Backlog — PapyrusPDF Engineering Review

Prioritised with MoSCoW. Built from the scope document (`scope-document.md`), the approved intent statement (`ideation/intent-capture/intent-statement.md`) and the answers in `scope-definition-questions.md`.

| Order | ID | Backlog item | Priority | Depends on | Done when | Source |
|-------|----|--------------|----------|------------|-----------|--------|
| 1 | IB-1 | Contributor documentation in English and Brazilian Portuguese: architecture, build and run, testing, contributing | Must | — | A newcomer can install, build and run the app and its tests by following it step by step (D1) | intent statement; Q1; Q2 |
| 2 | IB-2 | Automatic checks on every pull request on GitHub | Must | IB-1 | Every pull request shows a clear pass or fail (D2) | intent statement; Q1 |
| 3 | IB-3 | Code clean-up: style checker clean, very large files split into smaller, clearly named parts | Must | IB-2 | The style checker reports no warnings and the very large files are split (D4), while existing features and tests still pass (D3) | Q1; Q4; Q5 |
| 4 | IB-4 | Rename Portuguese names and comments in the code to English | Must | IB-2 | Names and comments in the code are in English (D5), while existing features and tests still pass (D3) | Q3; Q4 |
| — | IB-5 | Fix real bugs the code review finds | Should | — | Each bug found has a fix and a test that shows it is fixed | Q4; Q6 |
| — | IB-6 | Keep a list of feature ideas for a later round | Could | — | The list exists and is linked from the documentation or tracked as GitHub issues | Q6; intent statement |
| — | — | Brand-new features, a user guide, new screen languages, rewriting in another programming language | Won't (this round) | — | — | Q2; Q3; Q6 |

## Notes

- IB-3 and IB-4 come after IB-2 so the automatic checks protect the many file changes they make. (scope document)
- All four Must items are required for the round to count. (Q1)
- There is no deadline, so order, not a date, sets what comes first. (Q7)
- Progress on each item is tracked as a GitHub issue or pull request. (intent statement)

## Assumptions & Open Questions

- The existing test suite's current pass/fail state is the baseline for "existing tests still pass"; it is recorded by the code review stage before any change. [assumption]
