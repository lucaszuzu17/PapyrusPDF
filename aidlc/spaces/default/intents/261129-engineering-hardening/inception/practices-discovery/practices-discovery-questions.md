# Practices Discovery — Interview Questions

Context: the draft practices in `team-practices.md` were inferred from the repository and the code review (see `evidence.md`). These questions settle what the evidence could not. Each has a recommended answer.

## Q1. [Release engineer] How changes reach the main branch

Today every change is committed straight onto `main`. Automatic checks on every pull request (agreed in scope) only work if changes arrive as pull requests.

A. Each change goes on its own branch, is sent as a pull request, is merged only when the checks pass, and is squashed into one commit (recommended)
B. Pull requests, but merged keeping every individual commit
C. Keep committing straight to `main`
D. Not yet defined
X. Other (please specify)

[Answer]: A. Each change goes on its own branch, is sent as a pull request, is merged only when the checks pass, and is squashed into one commit (recommended)

## Q2. [Release engineer] Blocking a merge until the checks pass

GitHub can refuse to merge a pull request until its checks are green ("branch protection"). You would switch this on yourself in the repository's settings; nothing here changes your GitHub settings.

A. Yes: require a pull request and green checks on `main`, with no required reviewer since you work alone (recommended)
B. Yes, and also require someone to approve each pull request
C. No: the checks only inform, they never block
D. Not yet defined
X. Other (please specify)

[Answer]: A. Yes: require a pull request and green checks on `main`, with no required reviewer since you work alone (recommended)

## Q3. [Release engineer] Build a thin end-to-end slice first?

A walking skeleton is a minimal version that runs the whole way through, built first to prove the pieces connect before the real features go in. PapyrusPDF already runs end to end.

A. No: the app already runs end to end, so there is nothing to prove first (recommended)
B. Yes: build the smallest working slice of the changes first, check it, then do the rest
C. Not applicable
D. Not yet defined
X. Other (please specify)

[Answer]: A. No: the app already runs end to end, so there is nothing to prove first (recommended)

## Q4. [Quality engineer] When tests are written

The project's history writes tests after the code. One small addition helps prove bug fixes: write a test that fails because of the bug, then fix it so the test passes.

A. For a bug fix: a failing test first, then the fix. For everything else: the change first, then its tests (recommended)
B. Always the test first, then the code (test-driven development)
C. Always the code first, then the tests
D. Not yet defined
X. Other (please specify)

[Answer]: A. For a bug fix: a failing test first, then the fix. For everything else: the change first, then its tests (recommended)

## Q5. [Quality engineer] Test coverage (how much of the code the tests exercise)

Coverage is a percentage; a minimum can block changes that drop below it.

A. Measure it and show the number on every pull request, with no minimum this round (recommended)
B. Measure it and require a minimum (for example 80%)
C. Do not measure it
D. Not yet defined
X. Other (please specify)

[Answer]: A. Measure it and show the number on every pull request, with no minimum this round (recommended)

## Q6. [Quality engineer] The full "click through the app" tests

The project has end-to-end tests that open the real app and click buttons. They need a desktop window and are slow, and they have not been tried on GitHub's machines.

A. Run them by hand and before every release, not on every pull request (recommended)
B. Run them on every pull request too
C. Do not run them
D. Not yet defined
X. Other (please specify)

[Answer]: A. Run them by hand and before every release, not on every pull request (recommended)

## Q7. [Release engineer] What the automatic checks run on each pull request

The app depends on Windows fonts and Windows-only parts, so the checks run on a Windows machine on GitHub (GitHub Actions).

A. On Windows with Node 24: install, type-check, style check, tests with coverage, and a build; plus a security check of the libraries that warns without blocking, and GitHub's security alerts for libraries (recommended)
B. The same, but the library security check blocks the merge
C. Only the tests
D. Not yet defined
X. Other (please specify)

[Answer]: A. On Windows with Node 24: install, type-check, style check, tests with coverage, and a build; plus a security check of the libraries that warns without blocking, and GitHub's security alerts for libraries (recommended)

## Q8. [Release engineer] How releases are published

Today you build the installer and publish releases yourself. Automating it, code signing and auto-update are bigger projects.

A. Stay manual, following a written checklist: release from `main` after green checks, run the click-through tests on the installed build, tag the version, publish on GitHub Releases, keep old releases available; signing and auto-update go on the ideas list (recommended)
B. Automate the release build and publishing on GitHub in this round
C. Keep releasing as today with no checklist
D. Not yet defined
X. Other (please specify)

[Answer]: A. Stay manual, following a written checklist: release from `main` after green checks, run the click-through tests on the installed build, tag the version, publish on GitHub Releases, keep old releases available; signing and auto-update go on the ideas list (recommended)

## Q9. [Developer] Style checker and formatter

A style checker finds risky or inconsistent code; a formatter fixes spacing and layout automatically. The first formatting pass touches many files, so it is best kept in its own pull request.

A. ESLint (style checker) and Prettier (formatter), set up to match the current style (lines up to 120 characters), with the first formatting pass in its own pull request (recommended)
B. Biome (one tool that does both)
C. Only a formatter, no style checker
D. Not yet defined
X. Other (please specify)

[Answer]: A. ESLint (style checker) and Prettier (formatter), set up to match the current style (lines up to 120 characters), with the first formatting pass in its own pull request (recommended)

## Q10. [Developer] When a source file counts as "very large"

Scope says very large files get split. We need a number to check against.

A. Over about 500 lines; translation files are split by language rather than by topic (recommended)
B. Over about 1,000 lines
C. No fixed number: split only the two biggest files (the translations file and the PDF engine core)
D. Not yet defined
X. Other (please specify)

[Answer]: A. Over about 500 lines; translation files are split by language rather than by topic (recommended)

## Q11. [Product owner] Permanent rules for this project (select all that apply)

These become standing rules every future change must follow.

A. NEVER add network connections or telemetry: the app stays 100% offline (recommended)
B. ALWAYS keep existing tests passing and add tests for new behaviour (recommended)
C. NEVER rename a saved setting, file or user-typed placeholder without keeping the old name working, so no user loses data (recommended)
D. None of these
X. Other (please specify)

[Answer]: A, B, C

## Consolidated Summary Confirmation

- Way of working: each change on its own branch, sent as a pull request, merged only when checks pass, squashed into one commit; the integration branch is `main` (Q1)
- Branch protection: require a pull request and green checks on `main`, with no required reviewer; you switch it on in GitHub settings yourself (Q2)
- No walking skeleton: the app already runs end to end (Q3)
- Testing order: for a bug fix, a failing test first, then the fix; for everything else, the change first, then its tests (Q4)
- Coverage: measured and shown on every pull request, no minimum this round (Q5)
- Click-through tests: run by hand and before every release, not on every pull request (Q6)
- Pull request checks on Windows with Node 24: install, type-check, style check, tests with coverage, build; plus a warning-only library security check and GitHub library alerts (Q7)
- Releases: manual with a written checklist; signing and auto-update go on the ideas list (Q8)
- Style: ESLint and Prettier matched to the current style, lines up to 120 characters, first formatting pass in its own pull request (Q9)
- "Very large" file: over about 500 lines; translation files split by language (Q10)
- Permanent rules: NEVER add network connections or telemetry; ALWAYS keep existing tests passing and add tests for new behaviour; NEVER rename a saved setting, file or user-typed placeholder without keeping the old name working (Q11)

Does this all look correct before I generate the artifact?

- Looks correct
- Request changes

[Answer]: Looks correct
