# Units Generation — Questions

Context: the components (`inception/domain-design/components.md`) and decisions (`decisions.md`) plus the requirements (`inception/requirements-analysis/requirements.md`) are split here into units of work. Every unit ships inside the same desktop app (one installer), so the only choices are how big each piece is and what must come before what. Each unit becomes one pull request.

## Q1. [Architect] How big each piece of work should be

Smaller pieces mean smaller pull requests that are easier to check and undo; bigger pieces mean fewer approval steps for you.

A. About 10 small pieces, each one pull request: docs; checks and style tools; formatting pass; four groups of bug fixes; file splits; English renaming; final docs refresh (recommended)
B. About 5 bigger pieces: docs; checks and style tools; all bug fixes; file splits and renaming; final docs refresh
C. One piece per requirement group (8 pieces, matching FR1–FR8)
D. Not yet defined
X. Other (please specify)

[Answer]: A. About 10 small pieces, each one pull request: docs; checks and style tools; formatting pass; four groups of bug fixes; file splits; English renaming; final docs refresh (recommended)

## Q2. [Architect] When the style check starts blocking pull requests

The code today would fail a strict style check. If the check blocks from the first day, every pull request fails until the formatting pass is done.

A. The style tools and checks arrive together, with the style step only reporting; the formatting pass then fixes everything and makes the style step blocking (recommended)
B. Block from the first day, even if pull requests stay red until the formatting pass
C. Not yet defined
D. Not applicable
X. Other (please specify)

[Answer]: A. The style tools and checks arrive together, with the style step only reporting; the formatting pass then fixes everything and makes the style step blocking (recommended)

## Q3. [Architect] Bug fixes before or after the big restructuring

The bug fixes, the file splits and the English renaming all touch the same files, so they cannot be done at the same time without clashes.

A. Bug fixes first, then file splits, then English renaming: each fix gets its test on code that is still familiar, and the renaming, which touches every file, comes last (recommended)
B. File splits and renaming first, then the bug fixes on the new structure
C. Not yet defined
D. Not applicable
X. Other (please specify)

[Answer]: A. Bug fixes first, then file splits, then English renaming: each fix gets its test on code that is still familiar, and the renaming, which touches every file, comes last (recommended)

## Q4. [Architect] Building pieces at the same time

Pieces that do not depend on each other could be built at the same time in separate copies of the project, but these pieces mostly edit the same files.

A. One piece at a time, in order, each merged before the next starts (recommended: avoids clashes in shared files)
B. Build independent pieces at the same time and resolve clashes when merging
C. Not yet defined
D. Not applicable
X. Other (please specify)

[Answer]: A. One piece at a time, in order, each merged before the next starts (recommended: avoids clashes in shared files)

## Consolidated Summary Confirmation

- About 10 small units, each one pull request: contributor docs; checks and style tools; formatting pass; four groups of bug fixes; file splits; English renaming; final docs refresh (Q1)
- The style step only reports at first; the formatting pass makes it blocking (Q2)
- Order of the restructuring: bug fixes, then file splits, then English renaming (Q3)
- Units are built one at a time, each merged before the next starts (Q4)
- All units ship inside the same desktop app and installer

Does this all look correct before I generate the artifact?

- Looks correct
- Request changes

[Answer]: Looks correct
