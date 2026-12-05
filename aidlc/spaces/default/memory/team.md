# Team-Level Rules

> This team's affirmed practices and corrections. Loaded after `org.md` as
> strict-additive guidance.
> Populated by the practices-discovery affirmation gate. Edit at the gate,
> not directly.

## Way of Working

- **Integration branch**: main
- **Branching** (Q1): we use GitHub Flow. Every change lives on its own
  short-lived branch made from `main`, named `<type>/<short-topic>` (for
  example `fix/batch-overwrite`, `docs/contributing`, `ci/pr-checks`), and
  reaches `main` only through a pull request. Nothing is committed straight to
  `main` any more.
- **Merging** (Q1): a pull request merges only when every automatic check is
  green. We squash-merge, so each pull request becomes one commit on `main`
  and the history stays linear. AI-DLC Construction worktrees use base `main`,
  target `main` and the `squash` strategy.
- **Protecting `main`** (Q2): GitHub branch protection on `main` requires a
  pull request and passing checks before merge, with no required reviewer
  approval, because the owner works alone and GitHub does not let someone
  approve their own pull request. The owner switches this on in the repository
  settings; the AI never changes account or repository settings.
- **Who decides** (inferred, from the scope document): the owner is the only
  decision-maker on scope and priorities. The AI assistant writes the changes;
  the owner approves each plan and clicks merge. Work is tracked as GitHub
  issues and pull requests.
- **Commit messages** (inferred, since v1.0.1): Conventional Commits in
  English, for example `feat(ui): ...`, `fix(ui): ...`, `docs(readme): ...`,
  `chore: ...`. The squash commit title follows the same form.
- **Versions** (inferred): Semantic Versioning with git tags `vX.Y.Z` and one
  `CHANGELOG.md` entry per release in Keep a Changelog style.

## Walking Skeleton

- **Stance** (Q3): off. We do not build a thin end-to-end slice first for
  changes to the existing app, because PapyrusPDF already runs end to end
  today; the pull request checks protect each change instead.
- **When to revisit**: when we start something brand new and large, such as a
  new subsystem or a second app, we decide again whether to build a thin
  end-to-end slice first.

## Testing Posture

- **Methodology**: custom
- **Methodology evidence**: the history is test-after (features shipped first and tests followed in the same release: CHANGELOG "Tests" sections for 0.5.1 and 0.6.0). The owner affirmed (Q4) keeping test-after for everyday work and adding failing-test-first for bug fixes, so "it failed before and passes after" proves each fix to an owner who does not read code. Two cadences mixed is why the value is `custom`.
- **Ordering**: for a bug fix, first write a regression test that fails on the current code, then fix the code and run the test until it passes; for every other change, implement the change first, then write and run that layer's tests together with the whole existing suite.
- **What must stay green** (scope boundary, project rule Q11-B): existing
  features keep working and every existing test keeps passing; anything new
  comes with its own tests; every bug fix comes with a regression test for that
  bug.
- **Test tools** (inferred): Node's built-in test runner (`node:test` with
  `node:assert/strict`) running the `.ts` files directly (`npm test`), plus an
  Electron end-to-end runner (`npm run e2e`, `npm run e2e:dist`).
- **Coverage** (Q5): line coverage is measured with Node's built-in coverage
  (`--experimental-test-coverage`) and reported on every pull request. There
  is no minimum percentage this round; a "must not go down" rule may be added
  later once the first number is known. `c8` is the alternative if the
  built-in reporter falls short.
- **End-to-end tests** (Q6): not a pull request gate. They run on demand (a
  manual run button on the GitHub workflow) and before every release on the
  packaged build. They can join the pull request checks once they run
  reliably on GitHub's machines.
- **Tests in CI** (Q7): every pull request runs the unit and integration tests
  with the coverage report on `windows-latest` with Node 24. A failing test
  blocks the merge. If the CPU-heavy OCR tests make the check too slow, they
  move to their own job **(to confirm)**.
- **Baseline first**: before the first code change we install dependencies
  with `npm ci` and record the result of `npm run typecheck` and `npm test`,
  so "existing tests keep passing" has a measured starting point.
- **Test language** (scope S4): test titles, assertion messages and test file
  names are in English.
- **Test quality** (construction guardrails): each new test file covers the
  happy path and at least two error or edge cases, and no test passes
  regardless of the implementation.

## Guard Policy

<!-- Affirmed by the team. Mode: strict, relaxed, or off. Strict here holds for every intent, whatever one person asks in chat; relaxed or off here applies to every intent whose policy came from its scope, unless project.md or the person sets another; changing this line changes it. A section under the retired Change Control heading, written by an earlier release, is still read. -->

## Deployment

- **What "deploy" means here** (inferred): PapyrusPDF is a Windows desktop
  app with no servers, so there is no staging or production environment. A
  release is a Windows installer (`PapyrusPDF-Setup-<version>.exe`) published
  on GitHub Releases. The framework default "deploy on merge to staging" does
  not apply.
- **Release flow** (Q8): releases stay manual and follow a written checklist:
  1. release only from `main` after its checks are green;
  2. raise the version in `package.json` and write the `CHANGELOG.md` entry;
  3. build the installer with `npm run dist` on Windows;
  4. run `npm run e2e:dist` against the packaged build as the smoke test, and
     stop the release if it fails;
  5. tag `vX.Y.Z` and publish a GitHub Release with the installer attached.
- **Release approval** (Q8): the owner's decision to publish is the manual
  approval; there is no automated release workflow this round.
- **Rollback** (Q8): earlier releases stay published on GitHub Releases, so a
  user can reinstall the previous installer; the installer keeps app data on
  uninstall (`deleteAppDataOnUninstall: false`). For a bad release we remove
  its "Latest" mark, point users to the previous release, and publish a fixed
  version.
- **Pull request checks** (Q7): GitHub Actions on `windows-latest` with
  Node 24 runs `npm ci`, the type check (`npm run typecheck`), the style check
  (`npm run lint`), the tests with coverage, and the bundle build
  (`npm run build`). Any failure blocks the merge. `npm audit` runs as a
  warning that never blocks, and GitHub's Dependabot security alerts are
  switched on. The full installer is not built on every pull request.
- **Ideas list, not this round** (Q8): code signing of the installer,
  automatic updates, an automated release workflow on version tags, and
  published checksums for the installer.

## Code Style

- **Formatter** (Q9): Prettier, set to match today's hand-written style:
  2-space indent, double quotes, semicolons, trailing commas, LF line endings
  (`.gitattributes` already forces LF), print width 120. The first formatting
  pass is its own pull request with no other change in it.
- **Linter** (Q9): ESLint with a flat config, the `typescript-eslint`
  recommended rules and `eslint-plugin-react-hooks`, run by `npm run lint`
  with `--max-warnings 0`, so a warning fails the check like an error.
- **TypeScript 7 fallback** (Q9, **to confirm**): the setup first confirms
  that `typescript-eslint` works with TypeScript 7.0.2. If it does not, Biome
  (one tool that lints and formats) replaces ESLint and Prettier with the same
  style settings.
- **Editor settings**: an `.editorconfig` carries the same indent and
  line-ending choices, so contributors' editors match the formatter.
- **Suppressions**: every lint-disable comment states its reason; the existing
  `react-hooks/exhaustive-deps` disables are reviewed when the linter is added.
- **Types** (inferred): TypeScript `strict` mode stays on and
  `npm run typecheck` passes. No new explicit `any`; existing ones are
  replaced or justified.
- **File size** (Q10): a source file over about 500 lines is "very large" and
  is split into smaller, clearly named modules. The translation dictionaries
  are split by language (pt, en, es) and are otherwise exempt, since they are
  data.
- **Language of the code** (scope S4): identifiers, comments, JSDoc and test
  titles are in English. Text users see stays in the `src/shared/i18n.ts`
  dictionaries (pt, en, es). Saved settings, saved file names and user-typed
  placeholders renamed to English keep reading their old names (project rule
  Q11-C).
- **Naming** (inferred): camelCase for functions and variables, PascalCase for
  React components and types; React component files are `PascalCase.tsx`,
  other modules `kebab-case.ts`.
- **Imports** (inferred): relative ESM imports with explicit `.ts` / `.tsx`
  extensions; no path aliases and no barrel files.
- **User-facing text** (inferred): every message a user can see goes through
  the i18n dictionaries; hard-coded user-facing messages are treated as bugs.
## Forbidden

<!-- Team-specific forbidden patterns -->

## Mandated

<!-- Team-specific mandates -->

## Corrections

<!-- Self-learning loop appends here. -->
