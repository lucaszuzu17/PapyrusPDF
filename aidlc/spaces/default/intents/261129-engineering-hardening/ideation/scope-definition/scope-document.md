# Scope Document — PapyrusPDF Engineering Review

Built from the approved intent statement (`ideation/intent-capture/intent-statement.md`) and the answers in `scope-definition-questions.md` (Q1–Q7).

## Goal of This Round

Make PapyrusPDF look and work like truly engineered software, so the project can be shared more widely and attract contributors (intent statement). The work happens in a fixed order: documentation, then automatic checks on every change, then code clean-up (intent statement). All three must be finished for this round to count (Q1).

## In Scope

| # | Capability | What it covers | Source |
|---|------------|----------------|--------|
| S1 | Contributor documentation | Written for developers who want to contribute: how the app is built (architecture), how to build and run it, how to test it, and how to contribute. Written in English and Brazilian Portuguese. | Q2; intent statement |
| S2 | Automatic checks on every change | Every pull request on GitHub is checked automatically and shows a clear pass or fail. | intent statement |
| S3 | Code clean-up | The code passes an automatic style checker with no warnings, and the very large source files are split into smaller, clearly named parts. | Q5 |
| S4 | English names in the code | Portuguese names and comments in the code are renamed to English, so contributors worldwide can read it. | Q3 |
| S5 | Bug fixes found by the review | Real bugs the code review finds are fixed. | Q6 |
| S6 | Feature ideas list | Feature ideas are collected in a list for a later round; they are not built now. | Q6 |

## Out of Scope (This Round)

| Item | Why | Source |
|------|-----|--------|
| Building brand-new features | No features were named; ideas go on the list (S6) for a later round. | Q6 |
| A user guide for people who use the app | This round's documentation is for contributors. | Q2 |
| Changing the languages the app's screens are shown in | The language change agreed for this round is the names in the code only. | Q3 |
| Rewriting any part of the program in another programming language | The language change agreed for this round is the names in the code only. | Q3 |

## Boundary Rules

- "The app still works exactly as before" applies to what exists today: existing features keep working and existing tests keep passing. Anything new comes with its own tests. (Q4)
- Renaming code to English (S4) and splitting files (S3) must not change what the app does for its users, by the rule above. (Q3, Q4, Q5)
- You are the only decision-maker on scope and priorities, and progress is tracked as GitHub issues or pull requests. (intent statement)

## Definition of Done for the Round

The round is done when every check below is a yes:

| # | Check (yes or no) | Source |
|---|-------------------|--------|
| D1 | A newcomer can install, build and run the app and its tests by following the written documentation step by step. | intent statement |
| D2 | Every pull request on GitHub is checked automatically and shows a clear pass or fail. | intent statement |
| D3 | Existing features still work and every existing test still passes. | intent statement; Q4 |
| D4 | The code passes the automatic style checker with no warnings, and the very large source files are split into smaller, clearly named parts. | Q5 |
| D5 | The names and comments in the code are in English. | Q3 |

## Sequencing and Dependencies

The order is dependency-first and matches the order you chose (intent statement):

1. Documentation (S1) first, because it describes the app as it is today and gives contributors a starting point.
2. Automatic checks (S2) next, so every later change is checked before it lands.
3. Clean-up and English names (S3, S4) last, because they change many files and are safest once the automatic checks (S2) protect them.
4. Bug fixes (S5) as the review finds them; the ideas list (S6) grows throughout.

There is no deadline for this round (Q7), so the order decides what comes first, not a date.

## Value Stream

```
[Contributor finds the repository]
        |
        v
[Reads the docs (S1): understands, builds, runs tests]
        |
        v
[Makes a change, opens a pull request]
        |
        v
[Automatic checks (S2) show pass or fail]
        |
        v
[Change lands in clean, English-named code (S3, S4)]
        |
        v
[Users get a better free PDF editor]
```

<!-- Text fallback: a contributor finds the repository, reads the docs to build and test the app, makes a change and opens a pull request, the automatic checks show pass or fail, the change lands in clean English-named code, and users get a better free PDF editor. -->

## Assumptions & Open Questions

- Whether the existing test suite passes today is not yet confirmed; the code review stage (Reverse Engineering) records the baseline before anything changes. [assumption]
