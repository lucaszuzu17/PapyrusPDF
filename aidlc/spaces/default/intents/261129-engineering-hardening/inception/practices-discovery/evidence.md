# Practices Discovery Evidence — PapyrusPDF

> Lead: `aidlc-pipeline-deploy-agent`. Step 2 drafted the practices from the
> repository; Step 5 integrated the owner's interview answers. Collaborators
> are off for this scope, so there are no contribution files and no support
> reviews. Snapshot: commit `3dfaf93` on branch `chore/aidlc-setup`; final
> integration 2026-11-29T13:06:07Z.

## Project Type and Baseline

- Brownfield, solo-owned public open-source repository (AGPL-3.0-or-later).
  Active scope `bugfix`, plan `engineering-hardening`, Test Strategy
  `Standard`, Depth `Standard` (`aidlc-state.md`).
- `aidlc/spaces/default/memory/team.md` and `project.md` were empty templates:
  this is the first run, so there was no affirmed baseline to re-use. The
  starting defaults came from `org.md`.
- The owner is not a programmer; the AI assistant does the work and the owner
  approves each stage and code plan.

## Sources Inspected (lead)

| Source | What it showed |
|---|---|
| `git log --all`, `git branch -a`, `git tag` | 17 commits, all by the one owner, all straight on `main` with no merge commits; one feature branch so far (`chore/aidlc-setup`). Tags `v0.3.0` to `v1.0.2`. Commit messages free-form Portuguese until `289c734`, Conventional Commits in English from `821cb34` (v1.0.1) on. |
| `gh release list` | 8 GitHub Releases (v0.3.0 to v1.0.2); v1.0.2 is "Latest". Releases follow the tags. |
| `package.json` | npm scripts `dev`, `build`, `start`, `typecheck`, `test` (12 explicit files with `node --test`), `fixtures`, `e2e`, `e2e:dist`, `dist`, `icon`; `engines.node >= 24.2`; electron-builder NSIS x64 config, `deleteAppDataOnUninstall: false`, no `publish`, no code signing. No `lint` or `format` script. |
| `tsconfig.json` | `strict`, ES2023, `moduleResolution: Bundler`, `noEmit`, `allowImportingTsExtensions`, includes `src`, `test` and the vite config. |
| `electron.vite.config.ts` | three targets (main, preload, renderer); main and preload externalize dependencies; React plugin on the renderer. |
| `CHANGELOG.md` | Keep a Changelog style, one entry per release; "Tests" subsections in 0.5.1 and 0.6.0 show tests added with or after the features (55 to 74 tests). |
| `README.md` | bilingual EN / PT-BR; development commands; download link to GitHub Releases; offline privacy promise. No contributing or branch/PR rules. |
| `.gitattributes`, `.gitignore` | LF line endings for all text; binaries marked for png/ico/pdf only (not onnx). |
| CI, lint and format config | **None**: no `.github/`, no ESLint, Prettier, EditorConfig, husky, `.nvmrc` or Dependabot files. |
| `code-structure` (`aidlc/spaces/default/codekb/PapyrusPDF/code-structure.md`) | layout, file sizes (11 files over 500 lines, largest `i18n.ts` 3,433 and `core.ts` 2,856), naming and import conventions, split seams. |
| `technology-stack` (`aidlc/spaces/default/codekb/PapyrusPDF/technology-stack.md`) | TypeScript 7.0.2, Electron 45, React 19, Vite 8, electron-vite 6, electron-builder 26, Node 24 test runner; explicit "Not Present" list (no linter, formatter, coverage, CI, hooks, Dependabot). |
| `dependencies` (`aidlc/spaces/default/codekb/PapyrusPDF/dependencies.md`) | native `onnxruntime-node` and WASM `mupdf` need a supported platform; Windows-only font lookup; no automated dependency updates or audit. |
| `code-quality-assessment` (`aidlc/spaces/default/codekb/PapyrusPDF/code-quality-assessment.md`) | test baseline (9 pass, 10 fail to load because `node_modules` is absent), no coverage tool, 8 `react-hooks/exhaustive-deps` disables, 8 explicit `any`, hand style (2-space, double quotes, semicolons, trailing commas, lines up to ~200), CI constraints (Windows runner, ~19 MB models, CPU-heavy OCR tests), Portuguese identifier inventory with migration needs. |
| `architecture` (`aidlc/spaces/default/codekb/PapyrusPDF/architecture.md`) | single-package layered Electron monolith, one deployable, offline-only (ADR-3), no environments or services. |
| `business-overview` (`aidlc/spaces/default/codekb/PapyrusPDF/business-overview.md`) | Windows-only desktop product, distributed as an NSIS installer on GitHub; offline privacy promise; contributors are a target audience. |
| Scope document (`ideation/scope-definition/scope-document.md`) and its questions | S1 to S6, boundary rules (existing behaviour and tests stay; new things bring their own tests), D1 to D5, PR-based tracking, owner as sole decision-maker. |
| Pipeline knowledge (`branching-strategies.md`, `cicd-patterns.md`, `deployment-strategies.md`) | menu used to match the history to a branching strategy and to pick CI gates proportionate to a solo desktop app. |
| Interview (`practices-discovery-questions.md`) | Q1 to Q11 answered; consolidated summary confirmed "Looks correct". |

## What Was Inferred, and How Strongly

| Area | Inference | Strength after the interview |
|---|---|---|
| Way of Working | History: direct commits to `main`, linear, SemVer tags. Future: GitHub Flow with squash-merge. | Affirmed (Q1, Q2) |
| Integration branch | `main` (only long-lived branch, `origin/HEAD`, `org.md` default). | Affirmed (Q1) |
| Walking Skeleton | Not needed: the app already runs end to end; `bugfix` scope declares `skeleton: off`. | Affirmed (Q3) |
| Testing Posture | Test-after historically, plus failing-test-first for bug fixes. | Affirmed (Q4); history evidence medium (CHANGELOG only) |
| Coverage | Node's built-in coverage, reported, no floor. | Affirmed (Q5) |
| End-to-end tests | Manual and pre-release only. | Affirmed (Q6) |
| CI provider and runner | GitHub Actions, `windows-latest`, Node 24. | Affirmed (Q7) |
| Deployment | Manual releases to GitHub Releases with a checklist; no environments. | Affirmed (Q8) |
| Code Style | ESLint + Prettier matched to the existing hand style, print width 120. | Affirmed (Q9); TypeScript 7 compatibility unconfirmed |
| File size | Over about 500 lines is "very large"; translations split by language. | Affirmed (Q10) |
| Permanent rules | Offline-only, tests stay green and new behaviour gets tests, no breaking renames of saved data. | Affirmed (Q11, all three) |

## Interview Decisions

| Question | Answer chosen |
|---|---|
| Q1. How changes reach `main` | A. Each change goes on its own branch, is sent as a pull request, is merged only when the checks pass, and is squashed into one commit |
| Q2. Blocking a merge until checks pass | A. Require a pull request and green checks on `main`, with no required reviewer; the owner switches it on in GitHub settings |
| Q3. Walking skeleton | A. No: the app already runs end to end |
| Q4. When tests are written | A. For a bug fix, a failing test first, then the fix; for everything else, the change first, then its tests |
| Q5. Coverage | A. Measured and shown on every pull request, no minimum this round |
| Q6. Click-through (end-to-end) tests | A. Run by hand and before every release, not on every pull request |
| Q7. Pull request checks | A. On Windows with Node 24: install, type-check, style check, tests with coverage, build; plus a warning-only library security check (`npm audit`) and GitHub's Dependabot alerts |
| Q8. Releases | A. Manual with a written checklist: release from `main` after green checks, e2e on the packaged build, tag, publish on GitHub Releases, keep old releases available; signing and auto-update go on the ideas list |
| Q9. Style tools | A. ESLint and Prettier matched to the current style, lines up to 120 characters, first formatting pass in its own pull request (Biome is the fallback if `typescript-eslint` cannot handle TypeScript 7) |
| Q10. "Very large" file | A. Over about 500 lines; translation files split by language |
| Q11. Permanent rules | A, B, C: NEVER add network connections or telemetry; ALWAYS keep existing tests passing and add tests for new behaviour; NEVER rename a saved setting, file or user-typed placeholder without keeping the old name working |
| Consolidated summary | Looks correct |

## Unresolved Uncertainty

- **TypeScript 7 and the linter.** Whether `typescript-eslint` supports
  TypeScript 7.0.2 could not be checked, because dependencies are not
  installed and nothing may be installed in this stage. The affirmed fallback
  is Biome. Code Generation must check this first.
- **End-to-end tests on a GitHub Windows runner.** Whether the Electron
  end-to-end runner works there (it needs a desktop window and real input
  events) is untested. It stays out of the pull request gate (Q6).
- **No functional test baseline yet.** `npm ci` has never been run on this
  machine, so "existing tests keep passing" can only be measured once it is.
  The recorded 9-of-19 result reflects missing dependencies, not real
  failures.
- **CPU-heavy OCR tests.** The scan expects the OCR tests to take minutes on
  CI. If the pull request checks run too long, slow tests may need their own
  job.
- **About 19 MB of ONNX models without Git LFS.** They are committed with no
  `binary` rule in `.gitattributes`, which affects checkout size and may
  affect line-ending handling. This is a clean-up item, not a practice.
