# Units of Work — PapyrusPDF Engineering Review

Built from the component catalogue (`inception/domain-design/components.md`), the decisions (`inception/domain-design/decisions.md`, ADR-001 to ADR-009) and the requirements (`inception/requirements-analysis/requirements.md`), following the answers in `units-generation-questions.md` (UQ1–UQ4). Every unit ships inside the same desktop app and installer (deployment model: embedded in the one Electron app); each unit is one pull request, built and merged one at a time (UQ4).

| Unit ID | Directory | Kind | Complexity | Deployment |
|---|---|---|---|---|
| U1 | u1-contributor-docs | spec | M | repository documents (not shipped in the app) |
| U2 | u2-ci-and-style-tools | packaging | M | repository tooling and GitHub workflows |
| U3 | u3-formatting-pass | packaging | M | whole repository |
| U4 | u4-recovery-and-batch-safety | service | M | embedded in the app (main process, worker, renderer) |
| U5 | u5-signed-pdf-save | library | L | embedded in the app (engine, renderer) |
| U6 | u6-security-hardening | service | L | embedded in the app (main, worker, preload, build variants) |
| U7 | u7-print-and-localised-text | library | M | embedded in the app (engine, main, i18n) |
| U8 | u8-file-splits | library | XL | embedded in the app (all large files) |
| U9 | u9-english-renaming | library | XL | embedded in the app and repository |
| U10 | u10-docs-refresh | spec | S | repository documents |

## U1 — u1-contributor-docs

- **Description:** the contributor documents, in English with Brazilian Portuguese versions (FR1, FR1.9).
- **Responsibilities:** CONTRIBUTING (set-up, `npm ci`, running the app, tests and click-through tests, branch and pull request rules), docs/ARCHITECTURE (process model, engine, IPC contract, main flows, from the code knowledge base), docs/RELEASING (release checklist and rollback), SECURITY, CODE_OF_CONDUCT, GitHub issue and pull request templates, NOTICE for bundled models and libraries, README development section, how to switch on branch protection (FR2.7), the ideas list as GitHub issues labelled `idea` with R11–R16, signing, auto-update, release automation and checksums (FR7.1).
- **Components:** ContributorDocumentation.
- **Boundaries:** documents only; no code change.
- **Notes:** commands that later units add (`lint`, `format:check`) are named as "added in the style-tools change"; U10 re-checks every command. Each translated pair links to the other.

## U2 — u2-ci-and-style-tools

- **Description:** the measured test baseline, the automatic pull request checks and the style tools (FR8, FR2.1–FR2.6, FR3.1–FR3.3, FR3.6).
- **Responsibilities:** run `npm ci`, `npm run typecheck` and `npm test` on the unchanged code and record the baseline; first confirm whether typescript-eslint supports the project's TypeScript version and pick ESLint + Prettier or Biome (FR3.6); add the formatter and linter configuration, `.editorconfig`, and `lint`, `format`, `format:check` scripts; add the GitHub Actions pull request workflow on windows-latest with Node 24 (npm ci, type check, lint, tests with coverage, build, npm audit as warning only); add the manual click-through workflow; add Dependabot configuration.
- **Components:** BuildTooling, CiWorkflows, TestSuite (coverage script).
- **Boundaries:** no source code reformatting; the lint step runs in report-only mode in this unit (UQ2).
- **Notes:** the check must finish within about 20 minutes (NFR1); if the OCR tests exceed it they move to a parallel job.

## U3 — u3-formatting-pass

- **Description:** the first whole-repository formatting pass and lint clean-up, then the style step becomes blocking (FR3.4, FR3.5, UQ2).
- **Responsibilities:** run the formatter over the repository in a pull request with no other change; fix or justify every lint finding, including the 8 existing `react-hooks/exhaustive-deps` disables; switch the CI lint step to blocking with `--max-warnings 0`.
- **Components:** BuildTooling, CiWorkflows, all source components (formatting only).
- **Boundaries:** no behaviour change; the full test suite equals the baseline.
- **Notes:** a hook-dependency fix that would change behaviour is justified with a reasoned disable instead, and recorded.

## U4 — u4-recovery-and-batch-safety

- **Description:** crash-recovery and batch fixes (FR6.1, FR6.3, FR6.8).
- **Responsibilities:** new RecoveryStore with draft ids from time plus a random part, atomic writes and discovery of 1.0.2 `tab_<n>` drafts (ADR-007); recovery drafts for every tab with unsaved changes; batch output that never overwrites a source or existing file, using "(processed)", "(processed 2)" suffixes.
- **Components:** RecoveryStore (new), MainProcess, RendererState, EngineWorker (BatchJob).
- **Boundaries:** no change to how a user restores or dismisses drafts beyond seeing older drafts too.
- **Notes:** regression tests first, each failing before the fix (team practices).

## U5 — u5-signed-pdf-save

- **Description:** signed documents keep valid signatures (FR6.2, ADR-006).
- **Responsibilities:** detect signed documents; incremental save for appendable changes; warning with Cancel before rewriting actions (page delete, move, rotate, compress, redact, flatten, password protection, watermark removal, sanitise, editing existing text); verification of the bytes on disk; fallback warning on every save if incremental save is unavailable.
- **Components:** PdfEngineCore, DigitalSignatures, RendererState, RendererFeatureCommands.
- **Boundaries:** signing itself and the certificate handling are unchanged.
- **Notes:** the list of rewriting actions is kept in one place that the engine and the renderer both read (follow-up to the Domain Design review finding on a single owner).

## U6 — u6-security-hardening

- **Description:** the security fixes (FR6.4, FR6.5, FR6.6, FR6.9).
- **Responsibilities:** cryptographically secure owner passwords; new EngineActionContract (runtime allowed-action list with a compile-time completeness check, renderer imports types only) enforced by the worker with argument checks; file IPC argument validation; sandbox attempt with the outcome recorded (ADR-005); separate test build with the click-through hook, published build without it, and `e2e:dist` switched to the test build (ADR-004); CSV cells starting with `=`, `+`, `-`, `@`, tab or carriage return neutralised, one CSV escaper.
- **Components:** EngineActionContract (new), EngineWorker, MainProcess, PreloadBridge, RendererUtilities, PdfEngineCore, DocumentFeatureHelpers, BuildTooling.
- **Boundaries:** no change to features users see.
- **Notes:** the release checklist (U1) gains "launch the published installer once by hand" (ADR-004 consequence); U10 confirms it.

## U7 — u7-print-and-localised-text

- **Description:** printing and language fixes (FR6.7, FR6.10).
- **Responsibilities:** per-sheet orientation for mixed portrait and landscape print jobs; the engine receives the UI language (with a way to update it for open documents) and uses SharedI18n for its error messages and the text it writes into documents (copy labels, signature appearance, comment summaries, CSV separators, default names, dates) (ADR-009).
- **Components:** SharedPrintMath, MainProcess, PdfEngineCore, DigitalSignatures, DocumentFeatureHelpers, MarkdownConverter, SharedI18n, PrintDialog.
- **Boundaries:** no new screen languages.
- **Notes:** one test per language for at least one message and one generated text.

## U8 — u8-file-splits

- **Description:** every source file under about 500 lines (FR4).
- **Responsibilities:** split the 11 large files along the seams in the code knowledge base: the PdfEngine facade over topic modules (ADR-001), i18n into an index plus one dictionary per language, features.ts per command group, state.tsx, PageView.tsx, type3.ts, styles.css, main/index.ts, PrintDialog.tsx, e2e.mjs, sign.ts.
- **Components:** PdfEngineCore, SharedI18n, RendererFeatureCommands, RendererState, PageInteraction, TextAndFontServices, RendererShell, MainProcess, PrintDialog, TestSuite, DigitalSignatures.
- **Boundaries:** moves code only; public names and behaviour unchanged; the full suite equals the baseline.
- **Notes:** large; may be built as several commits in one pull request, one file per commit.

## U9 — u9-english-renaming

- **Description:** English names everywhere, with saved data kept working (FR5).
- **Responsibilities:** English comments and JSDoc; English test titles, messages, file names and click-through markers; English protocol values; "papiro" to "papyrus" in identifiers, the bridge (`window.papyrus`), environment variables, temp prefixes and resource names; new SettingsMigration with the key mapping and value renames, copying legacy names at start-up and falling back to them (ADR-003); English placeholders beside `{data}`, `{arquivo}`, `{tipo}`; legacy `PapiroGS` watermarks still recognised; installer identity and package name unchanged.
- **Components:** SettingsMigration (new), all source components, TestSuite, BuildTooling.
- **Boundaries:** visible translations in pt, en and es unchanged.
- **Notes:** order inside the unit: comments, test titles and files, internal labels, protocol values, persisted keys with migration.

## U10 — u10-docs-refresh

- **Description:** bring the documents in line with the finished code (FR1.4, FR1.9).
- **Responsibilities:** update CONTRIBUTING, ARCHITECTURE and RELEASING for the new names, scripts, test build and sandbox outcome; check that every command named in the documents exists in `package.json`; keep English and Brazilian Portuguese versions matching.
- **Components:** ContributorDocumentation.
- **Boundaries:** documents only.
- **Notes:** this is where the D1 onboarding check is run end to end.
