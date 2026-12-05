# Intent Capture & Framing — Questions

## Sources

- [desc] Initial description: "i just want to review the program i made, i didnt do any docs, so i want to make it more professional, like a truly engineered software"
- [scope] Workflow-selected scope: `bugfix`.

## Q1. [Product owner] What "more professional" should mean (select all that apply)

You said you want PapyrusPDF to feel like "truly engineered software". That can mean several different kinds of work, and the answer decides where most of the effort goes.

A. Documentation people can read: how the app is built, why key decisions were made, how to build, test and contribute
B. Code quality: a cleaner structure (for example splitting the very large source files), consistent style, a linter and formatter
C. Confidence in changes: more automated tests and checks that run on every change (continuous integration)
D. Not yet defined — help me decide what matters most
X. Other (please specify)

[Answer]: D. Not yet defined

## Q2. [Product owner] Who the result is for (select all that apply)

The project is public on GitHub under AGPL-3.0, so the documentation and quality work could be aimed at different readers.

A. Me, as the maintainer coming back to the code months later
B. Outside contributors who might send pull requests on GitHub
C. People evaluating the project from the outside (users, recruiters or employers looking at the repository)
D. Not identified yet
X. Other (please specify)

[Answer]: X. Other: for everyone that need a free pdf editor with a premium quality

## Q3. [Product owner] What success looks like (select all that apply)

We need a pass/fail way to say "this is done", so the later stages can check against it.

A. Someone new can clone the repository, build it, run the tests and understand the architecture using only the written documentation
B. Every change is checked automatically: type-check, lint and the test suite pass in CI, and test coverage is measured against a target
C. The code passes a linter and formatter with no warnings, and no single source file is unmanageably large
D. Not yet defined
X. Other (please specify)

[Answer]: X. Other: i dont know, i am no programmer

## Q4. [Product owner] Why now

Knowing what triggered this helps decide what to do first.

A. I want to share the project more widely or attract contributors
B. Portfolio or career: I want the repository to show solid engineering skill
C. The code is getting hard to change safely (technical debt)
D. Not identified
X. Other (please specify)

[Answer]: A. I want to share the project more widely or attract contributors

## Q5. [Product owner] Who decides scope and priorities

This tells me whose approval counts when a trade-off comes up.

A. Only me
B. Me, taking input from contributors or users
C. Someone else (for example a client or an employer) has the final say
D. Not yet defined
X. Other (please specify)

[Answer]: A. Only me

## Q6. [Product owner] How progress should be reported

Some projects want each change announced in a particular place.

A. None needed: I will follow along in this conversation
B. Record the changes in CHANGELOG.md
C. Track the work as GitHub issues or pull requests
D. Not applicable
X. Other (please specify)

[Answer]: C. Track the work as GitHub issues or pull requests

## Q7. [Product owner] Language of the documentation

Your README is bilingual (English and Brazilian Portuguese), so the new documentation could follow the same pattern or not.

A. English only
B. Brazilian Portuguese only
C. Both English and Brazilian Portuguese
D. Not yet defined
X. Other (please specify)

[Answer]: C. Both English and Brazilian Portuguese

## Q8. [Product owner] What this first round should NOT do (select all that apply)

The plan for this work is already chosen; this question is only about what the app work itself should leave alone this time.

A. No new features and no visible changes to the user interface
B. No change to how the installer is built or how releases are published
C. No big rewrites: keep existing behaviour and restructure only in small, safe steps
D. None — anything is on the table
X. Other (please specify)

[Answer]: D. None — anything is on the table

## Q9. [Product owner] Follow-up to Q1: where to put the effort

In Q1 you left the focus open, and in Q4 you said you want to share the project and attract contributors. Contributors usually need, in this order: written docs to get started, automatic checks so they know their change did not break anything, and code that is easy to find their way around.

A. All three, in that order: docs first, then automatic checks, then code clean-up (recommended)
B. Docs only
C. Docs and automatic checks; leave the code structure as it is
D. Not yet defined — decide after the code review finds what is weakest
X. Other (please specify)

[Answer]: A. All three, in that order: docs first, then automatic checks, then code clean-up (recommended)

## Q10. [Product owner] Follow-up to Q3: how we will know it is done

In Q3 you said you are not a programmer, so here is a plain-language checklist I can hold the work to. Each item can be checked with a yes or no.

A. Accept this checklist (recommended): 1) a newcomer can install, build and run the app and its tests by following the written docs, step by step; 2) every pull request on GitHub is checked automatically and shows a clear pass or fail; 3) the app still works exactly as before, so every existing test still passes
B. Only items 1 and 3 (no automatic GitHub checks)
C. Only items 2 and 3 (no new written docs)
D. Not yet defined
X. Other (please specify)

[Answer]: A. Accept this checklist (recommended)

## Q11. [Product owner] Follow-up to Q8: new features in this round

In Q8 you said nothing is off limits. Your original request was about reviewing and professionalising what you already built, so I want to check whether that includes new app features.

A. No new features: improve how the app is built, tested and documented; fix real bugs the review finds (recommended)
B. New features are welcome in this round too
C. Not even bug fixes: only docs, checks and structure
D. Not yet defined
X. Other (please specify)

[Answer]: B. New features are welcome in this round too

## Consolidated Summary Confirmation

- Focus: all three kinds of work, in this order: documentation first, then automatic checks on every change, then code clean-up (Q1, Q9)
- Audience: everyone who needs a free PDF editor with premium quality (Q2)
- Done means: 1) a newcomer can install, build and run the app and its tests by following the docs step by step; 2) every pull request on GitHub is checked automatically and shows pass or fail; 3) the app still works exactly as before, with every existing test passing (Q3, Q10)
- Why now: to share the project more widely and attract contributors (Q4)
- Decision-maker: only you (Q5)
- Progress reporting: tracked as GitHub issues or pull requests (Q6)
- Documentation language: both English and Brazilian Portuguese (Q7)
- Boundaries: nothing is off limits; new features are welcome in this round too (Q8, Q11)
- Language changes: if the language of something in the project needs to change, it can be changed (Q12)

Does this all look correct before I generate the artifact?

- Looks correct
- Request changes

[Answer]: Looks correct

## Q12. [Product owner] Addition given with the summary confirmation: changing the language of things

When confirming the summary, you added an idea to it. It is recorded here in your words.

A. Changing the language of something in the project is allowed when needed
B. Keep the language of everything as it is
C. Not applicable
D. Not yet defined
X. Other (please specify)

[Answer]: X. Other: yes, just add the idea that, if you need to change the language of something, you can do it
