# Contributing to PapyrusPDF

> Leia em português: [CONTRIBUTING.pt-BR.md](CONTRIBUTING.pt-BR.md)

Thank you for helping. PapyrusPDF is a free, 100% offline PDF editor for Windows built with Electron, TypeScript, React and MuPDF. This guide takes you from a clean clone to a merged pull request.

Related documents:

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the app is built (processes, engine, IPC contract, main flows).
- [docs/RELEASING.md](docs/RELEASING.md): the release checklist and rollback.
- [SECURITY.md](SECURITY.md): how to report a vulnerability privately.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md): how we treat each other.

## Prerequisites

- Windows 10 or 11, 64-bit. The app, the system-font fallback, the installer and the click-through tests are Windows-specific.
- Node.js 24.2 or later (npm comes with it). The tests run the `.ts` files directly through Node's built-in type stripping, which needs Node 24.
- Git.
- About 1.2 GB of free disk space for `node_modules`, and an internet connection for the first install. The repository itself carries about 19 MB of OCR models in `models/ocr/`.

## Set up and run the app

```bash
git clone https://github.com/lucaszuzu17/PapyrusPDF.git
cd PapyrusPDF
npm ci
npm test
npm run dev
```

- `npm ci` installs the exact versions from `package-lock.json` and then downloads the Electron binary (`postinstall`). Use `npm ci`, not `npm install`, so your tree matches the lockfile and the checks. Warnings about deprecated packages, moderate vulnerabilities and the install script of `onnxruntime-node` are expected; nothing needs to be approved or fixed for the app and the tests to work.
- `npm test` shows that the set-up works: every test passes on a fresh `main`.
- `npm run dev` starts Electron with the Vite dev server and hot reload. It uses the same profile folder as an installed PapyrusPDF (recent files and recovery drafts), and only one PapyrusPDF runs at a time: close the installed one first, or the new window does not open.
- `npm start` builds the production bundles and runs them (`electron-vite preview`), which is closer to what users get. It uses the same profile folder, saved settings included.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the app in development with hot reload |
| `npm start` | Build and run the production bundles |
| `npm run typecheck` | TypeScript strict type check (`tsc --noEmit`) |
| `npm run lint` | Style check with Biome; any warning fails it |
| `npm run format` | Format the code with Biome (Markdown files stay as they are) |
| `npm run format:check` | Check the formatting without changing files |
| `npm test` | Run the unit and integration tests (`node:test`) |
| `npm run test:coverage` | Run the same tests with a line coverage report, as the pull request check does |
| `npm run build` | Build the `main`, `preload` and `renderer` bundles into `out/` |
| `npm run e2e` | Build the test build, then run the click-through tests in real Electron windows |
| `npm run fixtures` | Recreate the sample PDFs in `test/fixtures/` used by the click-through tests |
| `npm run build:e2e` | Build the test build (the same source plus the click-through test hook) into `out-test/`; `npm run e2e` does it for you |
| `npm run dist` | Build the Windows x64 NSIS installer into `dist/` |
| `npm run dist:e2e` | Package the test build, unpacked, into `dist-test/`; never publish it |
| `npm run e2e:dist` | Run the click-through tests against the packaged test build in `dist-test/win-unpacked` (run `npm run dist:e2e` first) |
| `npm run icon` | Regenerate the vector icons in `build/` |

## Before you open a pull request

Run these and make sure each one passes:

1. `npm run typecheck`
2. `npm run lint` and `npm run format:check` (`npm run format` fixes the formatting)
3. `npm test`
4. `npm run build`
5. `npm run e2e` when you changed something a user clicks through (the ribbon, dialogs, the viewer, saving or printing)

On GitHub, the pull request check (`.github/workflows/ci.yml`) runs `npm ci`, the type check, the style check, the format check, the tests with coverage and the build, on Windows with Node 24. A failure in any of them blocks the merge. `npm audit` runs last and only warns.

### What fails a change

Besides the tests of the app, `npm test` checks the project itself:

- **File size:** `test/file-size.test.ts` fails when a file in `src/` or `test/` has more than 550 lines. Only the three translation dictionaries are excused.
- **English names:** `test/english-names.test.ts` fails on a Portuguese word in a comment, a test title or a file name, and on the program's old name, "papiro", outside a short list of allowed places.
- **Translations:** `test/i18n.test.ts` fails when a text is missing in Portuguese, English or Spanish. `test/engine-language.test.ts` fails when an engine error is written straight in the code.
- **Engine actions:** `npm run typecheck` fails while a public `PdfEngine` method is in neither list of `src/shared/engine-actions.ts`, and `test/engine-actions.test.ts` checks the calls the app makes against the list.
- **Windows and the test hook:** `test/window-security.test.ts` and `test/test-hook.test.ts` fail when a window loses its sandbox or the click-through hook could reach the published build.
- **Saved names:** `test/settings-migration.test.ts` fails when what version 1.0.2 saved no longer loads.
- **Documents:** `test/docs.test.ts` (see "Documentation in two languages").
- **Workflows and style settings:** `test/tooling.test.ts`.

`package.json` lists the test files one by one. A new test file runs only after you add it to both `test` and `test:coverage`.

### Notes on the tests

- To run one test file, use `node --test test/i18n.test.ts` (any file name works).
- The whole suite takes about ten seconds on a recent computer. The neural OCR tests (`test/ocr-neural.test.ts`) use the most CPU and take about four of them.
- The engine tests load `mupdf` and the OCR models. If you see `ERR_MODULE_NOT_FOUND: Cannot find package 'mupdf'`, the dependencies are not installed: run `npm ci`.
- `npm run test:coverage` has sometimes hung in `test/ocr-neural.test.ts` while the computer was busy. The cause is not known. If nothing happens for a minute, press Ctrl+C, check in Task Manager that no `node.exe` of that run is left, close what keeps the computer busy and run it again. On GitHub, the job stops by itself after 20 minutes: run it again there.

### Click-through tests

- `npm run e2e` opens real windows and sends them mouse and keyboard input. Do not use the mouse or the keyboard while it runs, and keep the pointer away from the test window: a mouse moved over it gets mixed with the test's own gestures and can fail the run.
- The scenarios click on Portuguese labels, so `test/run-e2e.mjs` opens the test window in Portuguese, whatever the language of Windows.
- They use a profile of their own, in the temporary folder, so your settings and recent files are not touched.
- Screenshots land in `test/e2e-out/`. To run one scenario: `npm run e2e -- --only=tabs` (scenarios: `sample`, `form`, `scanned`, `features`, `tabs`).
- Once in a while a run fails because the paragraph editor does not open, so far always in the first run after a build. The cause is not known. Run the scenario again; if it fails twice, treat it as a real failure.
- On GitHub they run only by hand (**Actions** > **E2E (manual)** > **Run workflow**) and are not a pull request check. They have never run there yet.

## Branches, commits and pull requests

We use GitHub Flow:

- Make a short-lived branch from an up-to-date `main`, named `<type>/<short-topic>`, for example `fix/batch-overwrite`, `docs/contributing`, `ci/pr-checks`.
- Nothing is committed straight to `main`. Every change reaches `main` through a pull request.
- Write commit messages and the pull request title as Conventional Commits in English: `feat(ui): ...`, `fix(engine): ...`, `docs(readme): ...`, `test: ...`, `chore: ...`.
- A pull request merges only when every automatic check is green. We squash-merge, so each pull request becomes one commit on `main` and its title becomes the commit title.
- Keep each pull request to one topic. A formatting pass, for example, goes in its own pull request with no other change.
- Fill in the pull request template checklist.

## Tests we expect

- **Bug fix:** first write a regression test that fails on the current code, then fix the code and run the test until it passes. Say in the pull request that the test failed before the fix.
- **Any other change:** make the change, then write its tests and run them together with the whole existing suite.
- New behaviour always comes with its own tests. Every existing test keeps passing.
- Each new test file covers the happy path and at least two error or edge cases. A test must be able to fail: no test that passes whatever the code does.
- Test titles, assertion messages and test file names are in English.

## Code style

- TypeScript `strict` stays on and `npm run typecheck` passes. No new explicit `any`.
- 2-space indent, double quotes, semicolons, trailing commas, LF line endings, lines up to 120 characters. Biome formats the code this way and checks its style; its settings are in `biome.jsonc`, and `.editorconfig` gives editors the same indent and line endings.
- Every `biome-ignore` comment states its reason.
- Identifiers, comments and JSDoc are in English.
- Every message a user can see goes through the dictionaries in `src/shared/i18n/` (`pt.ts`, `en.ts` and `es.ts`), in Portuguese, English and Spanish. A hard-coded user-facing message is a bug.
- camelCase for functions and variables, PascalCase for React components and types. React component files are `PascalCase.tsx`; other modules are `kebab-case.ts`.
- Relative ESM imports with explicit `.ts` / `.tsx` extensions; no path aliases and no barrel files.
- A source file over about 500 lines is too large: split it into smaller, clearly named modules.

## Project rules

These rules hold for every change:

- **Offline only.** Never add a network connection or telemetry to the app. PapyrusPDF stays 100% offline.
- **Keep tests green.** Keep every existing test passing and add tests for new behaviour.
- **Never break saved data.** Never rename a saved setting, file or user-typed placeholder without keeping the old name working, so no user loses data.

## Documentation in two languages

The contributor documents exist in English (the main version) and in Brazilian Portuguese (`*.pt-BR.md`). Each one links to its translation. When you change an English document, update its Portuguese version in the same pull request, keeping the same sections in the same order. The README has both languages in one file.

`test/docs.test.ts` checks that:

- both versions exist, link to each other and have the same number of sections and subsections;
- every `npm run` command named in the documents exists in `package.json`, every script a contributor runs is in the table above, and both languages have the same table;
- every source file, test file and folder named in the documents exists. Text in angle brackets and patterns with `*` are left out, and the test lists the few names that are examples.

## Ideas for later

Ideas that are not part of the current work are kept as GitHub issues with the label `idea`: [open ideas](https://github.com/lucaszuzu17/PapyrusPDF/issues?q=is%3Aissue+label%3Aidea). To suggest one, open an issue with the "Feature idea" template.

The list starts with these items:

- **R11** Restart the engine worker after a crash; today a worker crash closes the engine for every tab.
- **R12** Check signing of password-protected PDFs, where the signature placeholder may be encrypted.
- **R13** Pick the signer certificate during verification by the issuer and serial number instead of the common name.
- **R14** Map text-pattern matches to characters correctly when a character is more than one UTF-16 unit (affects redaction rectangles).
- **R15** Store the OCR models with Git LFS or mark `*.onnx` as binary in `.gitattributes`.
- **R16** Unsigned installer and no update channel (see the next items).
- Code signing of the installer.
- Automatic updates. This would add a network connection, which the offline rule forbids, so it needs the owner's decision first.
- An automated release workflow on version tags.
- Published checksums for the installer.

R11 to R16 come from the engineering review of the code. Smaller problems that are known today are listed under "Known gaps" in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Maintainer settings

These settings live in the GitHub repository and only the owner can change them. This guide describes them; no automated change touches them.

**Protect `main`:**

1. Open the repository on GitHub, then **Settings** > **Branches** (or **Settings** > **Rules** > **Rulesets**) and add a rule for the branch `main`.
2. Turn on **Require a pull request before merging**, with **Required approvals** set to 0. The owner works alone and GitHub does not let anyone approve their own pull request.
3. Turn on **Require status checks to pass before merging** and select **Check (Windows, Node 24)**, the job of the pull request check (it appears in the list after it has run once on GitHub).
4. Save the rule.

**Merging:** under **Settings** > **General** > **Pull Requests**, keep **Allow squash merging** on and turn the other merge methods off, so `main` stays linear.

**Security:** under **Settings** > **Code security**, turn on **Private vulnerability reporting** (used by [SECURITY.md](SECURITY.md)) and **Dependabot alerts**.

**Ideas list:** create the label `idea` (**Issues** > **Labels** > **New label**) and open one `idea` issue for each item under "Ideas for later".
