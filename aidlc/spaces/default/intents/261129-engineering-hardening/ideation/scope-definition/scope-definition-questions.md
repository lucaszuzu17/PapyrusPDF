# Scope Definition & Prioritization — Questions

Context: the intent statement (`ideation/intent-capture/intent-statement.md`) sets the order docs, then automatic checks, then code clean-up, with three yes/no done-checks. The product review of that statement left a few open points; these questions settle them so the scope is clear.

## Q1. [Product owner] Must-haves for this round

The agreed order is documentation, then automatic checks on every change, then code clean-up. If time runs short, which of these must be finished for this round to count?

A. Documentation and automatic checks are must-haves; code clean-up is a should-have (recommended)
B. All three are must-haves
C. Only documentation is a must-have
D. Not yet defined
X. Other (please specify)

[Answer]: B. All three are must-haves

## Q2. [Product owner] Who the documentation is mainly for this round

Documentation can be written for developers who want to help (how the app is built, how to build and test it, how to contribute) or for people who use the app (how to use its features). The two take different work.

A. Developers who want to contribute: architecture, building, testing and a contributing guide (recommended, since your goal is to attract contributors)
B. People who use the app: a user guide to its features
C. Both
D. Not yet defined
X. Other (please specify)

[Answer]: A. Developers who want to contribute: architecture, building, testing and a contributing guide (recommended, since your goal is to attract contributors)

## Q3. [Product owner] What "change the language of something" means

At the summary you said that if the language of something needs to change, it can be. Some names in the code and test files are in Portuguese today (for example a test file called "protecao", Portuguese for protection). "Language" can mean very different things here, so please pick what you meant (select all that apply).

A. Human language in the code: rename Portuguese names and comments in the code to English, so contributors worldwide can read it (recommended)
B. Human language in the app: add or change the languages the app's screens are shown in
C. Programming language: rewrite parts of the program in a different programming language
D. Not applicable
X. Other (please specify)

[Answer]: A. Human language in the code: rename Portuguese names and comments in the code to English, so contributors worldwide can read it (recommended)

## Q4. [Product owner] How "still works exactly as before" fits with new features

One done-check says the app must still work exactly as before, but you also said new features are welcome. Both can hold if the check is limited to what exists today.

A. The check covers what exists today: existing features keep working and existing tests keep passing; anything new comes with its own tests (recommended)
B. Existing behaviour may change if a new feature needs it, as long as you approve each change
C. No existing behaviour may change at all, so new features must not touch existing ones
D. Not yet defined
X. Other (please specify)

[Answer]: A. The check covers what exists today: existing features keep working and existing tests keep passing; anything new comes with its own tests (recommended)

## Q5. [Product owner] When code clean-up counts as done

The done-checks do not yet say when clean-up is finished, so it could be skipped or go on forever.

A. Done when the code passes an automatic style checker with no warnings and the very large source files are split into smaller, clearly named parts (recommended)
B. Best effort: improve what the review finds, with no fixed finish line
C. Skip clean-up in this round
D. Not yet defined
X. Other (please specify)

[Answer]: A. Done when the code passes an automatic style checker with no warnings and the very large source files are split into smaller, clearly named parts (recommended)

## Q6. [Product owner] Which new features, if any

You said new features are welcome, but none were named. New features compete for time with the docs, checks and clean-up you put first.

A. None named for now: keep a list of feature ideas for a later round, and fix real bugs the review finds (recommended)
B. I have specific features in mind (please list them)
C. Fix real bugs found in the review, but no brand-new features
D. Not yet defined
X. Other (please specify)

[Answer]: A. None named for now: keep a list of feature ideas for a later round, and fix real bugs the review finds (recommended)

## Q7. [Product owner] Deadline

A deadline would change how much fits in this round.

A. No deadline
B. Before the next release of the app
C. A specific date (please say which)
D. Not yet defined
X. Other (please specify)

[Answer]: A. No deadline

## Consolidated Summary Confirmation

- Must-haves: all three kinds of work must be finished for this round to count: documentation, automatic checks on every change, and code clean-up (Q1)
- Documentation readers: developers who want to contribute, covering architecture, building, testing and a contributing guide (Q2)
- Language changes: Portuguese names and comments in the code are renamed to English (Q3)
- "Still works as before" covers today's app: existing features keep working and existing tests keep passing; anything new comes with its own tests (Q4)
- Clean-up is done when the code passes an automatic style checker with no warnings and the very large source files are split into smaller, clearly named parts (Q5)
- New features: none named for now; keep a list of feature ideas for a later round and fix real bugs the review finds (Q6)
- Deadline: none (Q7)

Does this all look correct before I generate the artifact?

- Looks correct
- Request changes

[Answer]: Looks correct
