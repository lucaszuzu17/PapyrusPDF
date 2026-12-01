# Requirements — PapyrusPDF Engineering Review

Sources: the intent statement (`ideation/intent-capture/intent-statement.md`), the scope document (`ideation/scope-definition/scope-document.md`), the team practices (`inception/practices-discovery/team-practices.md`), the code knowledge base (`aidlc/spaces/default/codekb/PapyrusPDF/`: business-overview.md, architecture.md, code-structure.md, code-quality-assessment.md), and the answers in `requirements-analysis-questions.md` (RQ1–RQ6 below). "R1"–"R16" are the problem IDs from code-quality-assessment.md.

## Intent Analysis

- **Goal:** make PapyrusPDF a project that outside developers can understand, build, test and safely change, so it can be shared widely and attract contributors (intent statement), while users keep a free, offline, premium-quality PDF editor (business-overview.md).
- **Type:** brownfield enhancement and refactoring of an existing Electron + TypeScript + React desktop app (architecture.md), plus targeted bug fixes. Scope: system-wide (docs, tooling, CI, every source folder). Complexity: standard.
- **Order of work:** documentation, then automatic checks, then clean-up and English renaming, with bug fixes as found (scope document). All four Must items are required for the round to count (scope document).
- **Done means** checks D1–D5 of the scope document, made testable by the requirements below.

## Functional Requirements

### FR1 Contributor documentation (scope S1, RQ5)

- **FR1.1** The repository shall contain `CONTRIBUTING.md` explaining how to install prerequisites, run `npm ci`, run the app in development, run the type check, style check, unit tests and click-through tests, and send a pull request following the team's branch and squash-merge rules.
- **FR1.2** The repository shall contain an architecture guide (`docs/ARCHITECTURE.md`) describing the process model (main, engine worker, preload bridge, renderer), the engine, the IPC contract and the main data flows, derived from architecture.md and api-documentation.md, with diagrams that have a text fallback.
- **FR1.3** The repository shall contain a release checklist (`docs/RELEASING.md`) with the five release steps and the rollback procedure from team-practices.md (Deployment).
- **FR1.4** The README's development section shall link to the contributing guide, the architecture guide and the release checklist, and its commands shall match `package.json`.
- **FR1.5** The repository shall contain `SECURITY.md` stating how to report a vulnerability privately and which versions are supported.
- **FR1.6** The repository shall contain `CODE_OF_CONDUCT.md`.
- **FR1.7** The repository shall contain GitHub issue templates (bug report, feature idea) and a pull request template whose checklist includes: tests added or updated, checks green, docs updated.
- **FR1.8** The repository shall contain a `NOTICE` file listing the bundled OCR models and third-party libraries with their licences.
- **FR1.9** Every document in FR1.1–FR1.3 and FR1.5–FR1.6 shall exist in English as the main version and in Brazilian Portuguese, and each pair shall link to its translation (approval-handoff decision: English is the main version, Portuguese updated in the same change).

**Acceptance (D1):**
- Given a clean clone on a Windows machine with the documented prerequisites, When a newcomer follows `CONTRIBUTING.md` step by step, Then the app starts in development and `npm test` runs, with no step that is undocumented.
- Given any command named in the docs, When it is compared with `package.json` scripts, Then every named script exists.
- Given an English document from FR1.9, When its Brazilian Portuguese version is opened, Then both have the same sections in the same order.

### FR2 Automatic checks on every pull request (scope S2, team-practices.md)

- **FR2.1** A GitHub Actions workflow shall run on every pull request to `main` and on every push to `main`, on `windows-latest` with Node 24, executing in order: `npm ci`, `npm run typecheck`, `npm run lint`, the test suite with coverage, and `npm run build`.
- **FR2.2** Any failing step in FR2.1 shall make the check fail so GitHub shows a red result on the pull request.
- **FR2.3** The test step shall report line coverage in the check's output, with no minimum percentage (practices Q5).
- **FR2.4** The workflow shall run `npm audit` and report its findings without failing the check.
- **FR2.5** The repository shall configure Dependabot for npm and GitHub Actions dependency updates and security alerts.
- **FR2.6** A separate workflow shall let the owner run the click-through tests by hand from GitHub (manual trigger); it is not part of the pull request check (practices Q6).
- **FR2.7** The documentation shall tell the owner how to switch on branch protection for `main` (require a pull request and the FR2.1 check, no required reviewer); the change itself is made by the owner in GitHub settings (practices Q2).

**Acceptance (D2):**
- Given a pull request that introduces a type error, When the check runs, Then it fails at the type-check step.
- Given a pull request that breaks a unit test, When the check runs, Then it fails at the test step and names the failing test.
- Given a pull request with only a documentation change and a green baseline, When the check runs, Then every step passes and a coverage figure is shown.

### FR3 Style checker and formatter (scope S3, practices Q9)

- **FR3.1** The project shall have a Prettier configuration matching the current style (2-space indent, double quotes, semicolons, trailing commas, LF, print width 120) and `format` and `format:check` scripts.
- **FR3.2** The project shall have an ESLint flat configuration with the typescript-eslint recommended rules and the React hooks rules, and a `lint` script that fails on any warning (`--max-warnings 0`).
- **FR3.3** The project shall have an `.editorconfig` with the same indent and line-ending settings.
- **FR3.4** The first whole-repository formatting pass shall be a pull request that contains no other change.
- **FR3.5** Every lint-disable comment shall state its reason; the 8 existing `react-hooks/exhaustive-deps` disables shall be reviewed and either removed (by fixing the code) or justified.
- **FR3.6** If typescript-eslint does not support the project's TypeScript version, Biome shall replace ESLint and Prettier with equivalent settings, and FR3.1–FR3.3 apply to it instead.

**Acceptance (D4, part 1):**
- Given the repository after the clean-up, When `npm run lint` and `npm run format:check` run, Then both exit 0 with no warnings.

### FR4 Split very large files (scope S3, practices Q10)

- **FR4.1** No source file under `src/` or `test/` shall exceed about 500 lines, except the translation data, which shall be split into one file per language (pt, en, es).
- **FR4.2** Each split shall move code into smaller, clearly named modules without changing behaviour (the 11 files listed in code-quality-assessment.md "Large Files", using the seams in code-structure.md "Split Candidates").

**Acceptance (D4, part 2; D3):**
- Given the repository after the clean-up, When source line counts are measured, Then no file outside the per-language translation files is over about 500 lines.
- Given each split, When the full test suite and type check run, Then the results equal the recorded baseline (FR8) or better.

### FR5 English names in the code (scope S4, RQ4, project rule on saved names)

- **FR5.1** Comments and JSDoc in `src/`, `test/` and `build/` shall be in English.
- **FR5.2** Test titles, assertion messages, test file names (for example `pacote-a`, `protecao`) and click-through log markers shall be in English, with the `test` script and the click-through runner updated together.
- **FR5.3** Internal protocol values and operation labels in Portuguese (for example compression levels `nenhuma|leve|media|forte`, paper `Carta`, watermark colour keys, stamp ids) shall be renamed to English, producer and consumer together.
- **FR5.4** The internal name "papiro" shall be renamed to "papyrus" in code identifiers, the preload bridge, environment variables, temporary-file prefixes and internal resource names (RQ4).
- **FR5.5** Saved settings and files with Portuguese or "papiro" names (`recentes.json` and the `papiro.*` settings, including the saved handwritten signature) shall be migrated: the new version reads the old name when the new one is absent, writes the new name, and loses no data.
- **FR5.6** The user-typed placeholders `{data}`, `{arquivo}` and `{tipo}` shall keep working, with English equivalents added.
- **FR5.7** Documents previously watermarked by PapyrusPDF (resource names starting `PapiroGS`) shall still be recognised by watermark removal.
- **FR5.8** The installer's Windows identity (`appId` `local.papiro.pdf`) and the package name shall stay unchanged (RQ4).

**Acceptance (D5, D3):**
- Given a user profile created by version 1.0.2 with recent files, preferences and a saved signature, When the new version starts, Then the recent files, preferences and signature are all present.
- Given a header/footer template using `{data}` and `{arquivo}`, When it is applied, Then the date and file name are filled in as before.
- Given a PDF watermarked by version 1.0.2, When watermark removal runs, Then the watermark is removed.
- Given the source tree after renaming, When it is searched for Portuguese words in identifiers and comments, Then only translation data, user-facing aliases kept for compatibility, and migration code remain.

### FR6 Fix the High and Medium problems from the code review (scope S5, RQ1)

Each fix comes with a regression test written first that fails before the fix and passes after it (practices Q4).

- **FR6.1** (R1) Crash-recovery drafts shall never overwrite a draft from an earlier session: draft ids shall be unique across sessions.
- **FR6.2** (R2, RQ2) Saving a PDF that contains digital signatures shall keep the signatures valid by appending changes to the file instead of rewriting it; before any action that would invalidate a signature, the app shall warn the user and let them cancel; signature verification shall check the bytes on disk and not report an unchanged file as tampered.
- **FR6.3** (R3, RQ3) Batch processing shall never overwrite a source file or an existing file: when the output name already exists, the result is saved with a suffix such as `name (processed).pdf`, then `name (processed 2).pdf`, and so on.
- **FR6.4** (R4) Generated owner passwords shall use a cryptographically secure random source.
- **FR6.5** (R5) The main-process interface shall be narrowed: the engine call channel shall reject methods that are not part of the public engine interface, and file read/write channels shall validate their arguments; the renderer sandbox shall be switched on if this does not change behaviour, otherwise the reason shall be recorded in the architecture guide.
- **FR6.6** (R6) The installed app shall not load and run code named by an environment variable; the release smoke test (`npm run e2e:dist`) shall still work by a mechanism that an ordinary user environment cannot trigger.
- **FR6.7** (R7) Printing a document that mixes portrait and landscape pages shall size each printed sheet to its own orientation.
- **FR6.8** (R8) Every open tab with unsaved changes shall get a crash-recovery draft, not only the front tab.
- **FR6.9** (R9) CSV exports shall neutralise cells that start with `=`, `+`, `-`, `@`, a tab or a carriage return so spreadsheet programs do not run them as formulas.
- **FR6.10** (R10) Error messages from the engine and text the app generates inside documents (copy labels, signature appearance labels, comment summary headings, CSV page separators, default names, dates) shall follow the app's selected language (pt, en, es).

**Acceptance (examples; one regression test per item):**
- Given a session that crashed with a draft `A`, When a new session edits a document for longer than the auto-save interval without restoring, Then draft `A` still exists.
- Given a signed PDF, When the user adds a comment and saves, Then verification of the saved file reports the signature as valid for the signed revision; Given an action that would break a signature, When the user starts it, Then a warning appears and Cancel leaves the file unchanged.
- Given a batch whose output folder is the source folder, When it runs, Then no source file's content or modified time changes and each result has a suffixed name.
- Given a CSV export of a cell `=HYPERLINK(...)`, When the file is opened in a spreadsheet, Then it shows as text.
- Given the English UI, When opening a password-protected PDF with a wrong password, Then the error message is in English.

### FR7 Ideas list (scope S6, RQ1, practices Q8)

- **FR7.1** The project shall keep a list of ideas for later rounds (as GitHub issues labelled `idea`, linked from the contributing guide), containing at least: the 6 Low problems R11–R16, installer code signing, automatic updates, automated release workflow, and published checksums.

### FR8 Measured test baseline (scope D3, practices "Baseline first")

- **FR8.1** Before the first code change, dependencies shall be installed with `npm ci` and the results of `npm run typecheck` and `npm test` recorded (totals, passes, failures and their reasons) as the baseline that "existing tests keep passing" is measured against.

## Non-Functional Requirements

- **NFR1 Check duration:** the pull request check (FR2.1) shall finish within about 20 minutes on GitHub's `windows-latest` runner (RQ6); if the text-recognition tests exceed it, they move to a separate job that still blocks the merge.
- **NFR2 Offline:** no change shall add a network connection or telemetry to the app (project rule).
- **NFR3 No behaviour regressions:** every test that passes in the FR8 baseline shall still pass after every change, and existing features shall keep working (project rule; scope D3).
- **NFR4 No user data loss on upgrade:** upgrading from 1.0.2 shall keep recent files, preferences, saved signature and recovery drafts (project rule on saved names; FR5.5).
- **NFR5 Security:** owner passwords use a secure random source; the installed app runs no externally named code; main-process file and engine channels validate input (FR6.4–FR6.6). Each security-relevant change is described in the architecture guide.
- **NFR6 Maintainability:** zero lint warnings, formatter clean, no source file over about 500 lines except per-language translation files (FR3, FR4).
- **NFR7 Test quality:** each bug fix has a regression test that fails before the fix; each new test file covers the happy path and at least two error or edge cases; no test passes regardless of the implementation (team-practices.md, Testing Posture).
- **NFR8 Platform:** Windows 10/11 x64 and Node 24.2 or later, as today (technology stack); CI uses the same.
- **NFR9 Documentation sync:** a change to an English document in FR1.9 updates its Brazilian Portuguese version in the same pull request.

## Constraints

- Work arrives on `main` only through pull requests, squash-merged after green checks (team-practices.md).
- The installer identity and package name do not change (RQ4).
- The app stays 100% offline (project rule).
- CI must run on Windows: system fonts, native `onnxruntime-node` and the bundled models are Windows-specific in this project (code-quality-assessment.md).
- The owner is the only decision-maker and approves each plan; the AI assistant writes the changes (approval-handoff).

## Assumptions

- `npm ci` succeeds on a clean Windows machine with Node 24; if it does not, fixing it becomes the first task. [assumption]
- The click-through tests rely on Portuguese button labels; they will be updated together with FR5.2 so they keep working. [assumption]
- MuPDF's incremental save is available through the `mupdf` package in use, making FR6.2 feasible; if not, the warning-only behaviour applies and the owner is told. [assumption]

## Out of Scope

- Brand-new features (they go on the ideas list), a user guide, new screen languages, rewriting in another programming language (scope document).
- The 6 Low problems R11–R16 (ideas list, FR7).
- Changing the installer's Windows identity, code signing, automatic updates and automated releases (RQ4; practices Q8).

## Open Questions

- Whether typescript-eslint supports TypeScript 7.0.2 (decides ESLint + Prettier or Biome, FR3.6); checked at the start of the build.
- How the release smoke test is enabled without an environment-variable hook (FR6.6); decided in Domain Design.
- Whether the renderer sandbox can be switched on without changing behaviour (FR6.5); decided in Domain Design.
