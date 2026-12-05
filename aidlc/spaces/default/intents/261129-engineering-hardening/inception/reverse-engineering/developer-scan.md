# Developer Code Scan — PapyrusPDF

Repo: PapyrusPDF (unrecorded project-root repo) · Breadth: full scan · Depth: Standard · Commit: 3dfaf930d92a00058da6b6d3b1991377c981d507 · Scan date: 2026-11-29

## Developer Code Scan Results

### Scan Coverage
- **Analyzed deeply**:
  - package.json
  - tsconfig.json
  - electron.vite.config.ts
  - .gitignore
  - .gitattributes
  - src/main/ (index.ts, engine-worker.ts, markdown.ts, system-fonts.ts)
  - src/preload/index.ts
  - src/engine/core.ts (all 2856 lines)
  - src/engine/sign.ts, tier1.ts, forms.ts, watermarks.ts, compare.ts, tables.ts, fontname.ts, ocr-node.ts, ocr-paddle.ts, types.ts
  - src/shared/print-types.ts
  - src/renderer/index.html
  - src/renderer/src/state.tsx, features.ts, api.ts, App.tsx, password.ts, tts.ts, images.ts, Organizer.tsx, Thumb.tsx, env.d.ts
  - test/run-e2e.mjs, test/print.test.ts
  - README.md (Development, Architecture, Known Limitations, License sections)
- **Skimmed only** (headers, exports, call sites, targeted regions):
  - src/engine/docx.ts, fonts.ts, type3.ts, ocr-prep.ts
  - src/shared/i18n.ts (structure, helpers, key counts; the ~1,130 strings per language were not proof-read)
  - src/renderer/src/PageView.tsx, PrintDialog.tsx, Ribbon.tsx, Sidebar.tsx, Viewer.tsx, Dialogs.tsx, FileBackstage.tsx, TitleBar.tsx, icons.tsx, BrandMark.tsx, main.tsx, css.d.ts, styles.css
  - test/*.test.ts other than print.test.ts (imports, helpers, test counts), test/e2e.mjs (harness head), test/fixtures.ts
  - build/make-icon.ts
  - CHANGELOG.md (headings), docs/ (file names only: screenshots and icons)
  - package-lock.json (resolved versions of direct dependencies only)
- **Left out** (not opened):
  - node_modules/ (absent on disk; dependency folder)
  - out/, dist/ (build outputs; absent and git-ignored)
  - models/ocr/*.onnx (model binaries; only file names and sizes listed)
  - test/fixtures/, test/out/, test/e2e-out/, test/tmp/ (git-ignored generated data)
  - build/*.ico, build/*.png, docs/**/*.png (binary images)
  - LICENSE (standard AGPL-3.0 text)
  - AI-DLC install: .claude/, aidlc/, the AI-DLC block of .gitignore

### Packages Found
- papiro-pdf (productName PapyrusPDF 1.0.2) — single npm package, ESM (`"type": "module"`) — TypeScript 7 / TSX — offline Windows desktop PDF editor. There are no workspaces or sub-packages. It has four runtime layers: Electron main process (`src/main`), preload bridge (`src/preload`), React renderer (`src/renderer`), and a UI-free PDF engine (`src/engine`) that runs in a worker thread. A shared layer (`src/shared`) holds i18n and print maths.

### Build System
- **Type**: npm + electron-vite 6 (Vite 8 + Rollup) for bundling; electron-builder 26 for the Windows x64 NSIS installer; `tsc --noEmit` (TypeScript 7.0.2) for type checks; Node 24 built-in test runner (`node --test`) running `.ts` files directly (Node type stripping, `allowImportingTsExtensions`).
- **Config Files**: package.json (scripts + `build` block for electron-builder + `allowScripts`), package-lock.json (lockfile v3, 422 packages), tsconfig.json (strict, ES2023, Bundler resolution, noEmit), electron.vite.config.ts, .gitattributes (`* text=auto eol=lf`, png/ico/pdf binary).
- **Build Dependencies**: src/main/index.ts imports `./engine-worker.ts?nodeWorker` (electron-vite worker bundling) → src/engine/*; src/renderer imports src/engine/types.ts, src/engine/fontname.ts (pure helpers) and src/shared/*; src/preload exposes `window.papiro`. Runtime deps (mupdf WASM, onnxruntime-node native, tesseract.js data) are externalized (`externalizeDeps: true`) and loaded from node_modules at runtime; `asar: false`; models/ocr shipped via `files`.

### APIs Discovered
- Electron IPC (ipcMain.handle/on) — src/main/index.ts — 34 renderer→main channels (32 `invoke` handlers plus 2 fire-and-forget `send` channels: `state`, `recent-page`) and 5 main→renderer events (`open-path`, `win-maximized`, `fullscreen`, plus `progress` and `ocr-progress` forwarded from the engine worker).
- Preload bridge `window.papiro` — src/preload/index.ts — 40 members (1 generic `engine(doc, method, ...args)` RPC + 39 typed helpers and event subscriptions).
- Engine RPC surface — src/renderer/src/api.ts → `engine` IPC channel → src/main/engine-worker.ts — about 84 typed wrappers over PdfEngine public methods plus 16 worker "special" methods (OCR, batch, file exports, print preparation) and the inline `dispose`. The worker dispatches **any** PdfEngine method name except `_`-prefixed and `constructor` (no allowlist).
- No network APIs: the app makes no outbound calls (spellchecker disabled; HTML→PDF uses an isolated session that cancels http/https/ws requests).

### Frameworks & Libraries
- electron — 45.3.2 — desktop runtime (dev dependency; packaged by electron-builder)
- react / react-dom — 19.3.1 — renderer UI
- mupdf — 1.28.6 (AGPL-3.0-or-later) — PDF parse/render/edit/write (WASM)
- onnxruntime-node — 1.31.1 — PaddleOCR ONNX inference (CPU)
- tesseract.js — 7.0.0 + @tesseract.js-data/eng, por, spa 1.0.0 — fallback OCR
- node-forge — 1.4.4 — PKCS#12 parsing, PKCS#7 signing and verification
- electron-vite 6.0.0, vite 8.3.8, @vitejs/plugin-react 6.3.0 — bundling
- electron-builder 26.18.0 — NSIS installer
- typescript 7.0.2, @types/node 26.6.6, @types/react 19.3.0, @types/react-dom 19.3.0, @types/node-forge 1.3.14

### Test Coverage
- **Test Directories**: test/ (12 `*.test.ts` files, 80 `test()` cases; `test/e2e.mjs` + `test/run-e2e.mjs` Electron end-to-end harness with 5 scenarios; `test/fixtures.ts` generator)
- **Test Frameworks**: Node built-in `node:test` + `node:assert/strict`; E2E drives the real Electron window via `webContents.sendInputEvent` from inside the main process (`PAPIRO_E2E` env var).
- **Coverage Config**: absent (no c8/nyc/`--experimental-test-coverage` setup, no thresholds).
- **Baseline (run 2026-11-29, unchanged tree, node v24.22.3, no node_modules on disk)**:
  - `npm run typecheck` — could not run: `'tsc' is not recognized as an internal or external command` (exit 1). TypeScript is not installed because node_modules is missing; nothing was installed.
  - `npm test` — started, exit 1. The runner reported 19 tests: 9 pass, 10 fail, 0 skipped, 0 cancelled. The 9 passing tests are the 4 in test/i18n.test.ts and the 5 in test/print.test.ts (pure modules). The 10 failures are file-level load errors: `ERR_MODULE_NOT_FOUND: Cannot find package 'mupdf' imported from src/engine/core.ts` in engine, features, new-features, ocr-neural, pacote-a, protecao, review, text-editing, tier1 and tier2 test files. So 71 of the 80 declared tests never ran. This is an environment baseline (dependencies not installed), not a verdict on the code.

### Code Quality Indicators
- **Linting**: none. No ESLint/Prettier/EditorConfig config and no `lint` script. 8 `// eslint-disable-line react-hooks/exhaustive-deps` comments refer to a linter that is not installed.
- **CI/CD**: none. No `.github/` folder (no workflows, issue templates, CODEOWNERS or Dependabot). Releases are built locally with `npm run dist`; there is no code signing configuration.
- **Documentation**: README.md is bilingual EN/PT-BR (features, screenshots, install, shortcuts, development commands, architecture tree, known limitations, third-party licences). CHANGELOG.md follows Keep-a-Changelog style (0.3.0 → 1.0.2). There is no CONTRIBUTING, SECURITY, CODE_OF_CONDUCT or architecture document. Inline doc comments are plentiful (about 777 comment lines in src) but almost all are in Portuguese.

### Technical Debt Signals
- God files: src/shared/i18n.ts 3,433 lines (three dictionaries in one file); src/engine/core.ts 2,856 lines (one `PdfEngine` class with about 90 methods across documents, rendering, text, annotations, forms, attachments, layers, links, Bates numbering, page labels, OCR, exports and printing); features.ts 935; state.tsx 836; PageView.tsx 804; styles.css 710; main/index.ts 699; type3.ts 728; PrintDialog.tsx 666. 16 files are over 300 lines.
- Portuguese identifiers and protocol values: API enums `"leve" | "media" | "forte" | "nenhuma"`, `"A4" | "Carta"`, `"imagem"`; template tokens `{data}`, `{arquivo}`, `{tipo}`; stamp ids (`aprovado`, ...); watermark colour keys (`cinza`, `vermelho`, `azul`); file names `test/pacote-a.test.ts`, `test/protecao.test.ts`, `docs/capturas/*.png`, `docs/icone-*.png`, fixtures `amostra|formulario|escaneado.pdf`; `recentes.json` in userData; legacy brand "papiro" in `window.papiro`, `PAPIRO_*` env vars, `papiro.*` localStorage keys, `PapiroF/PapiroGS/PapiroIm` PDF resource names, package name `papiro-pdf`, appId `local.papiro.pdf`. All 80 test titles and most comments are Portuguese.
- Hard-coded Portuguese user-facing text in the engine and main process (about 33 `throw new Error("…")` messages, recipient watermark "Cópia de …", signature appearance "ASSINADO DIGITALMENTE", comment-summary exports, CSV page headers, `pt-BR` date formatting, `_comentarios.pdf` default name in PrintDialog, PAPER_MM labels). These bypass i18n and show in Portuguese whatever the UI language.
- Duplicated code: three WinAnsi/CP1252 encoders (core.ts `winAnsiHex`/`winAnsiByte`, sign.ts `winAnsiHexSimple`, tier1.ts `winAnsiSafeHex`), two CSV cell escapers, duplicated q/Q content-stream scanners (core `openStates`, watermarks `scanContent`), duplicated N-up ordering in main/index.ts and PrintDialog.tsx.
- Dead code: core.ts `winAnsiHex`, `textWidth`, private `b14()`; ocr-prep.ts `preprocessPixmapForOcr` (no callers). sign.ts `generateTestPfx` is test-only but ships in production code.
- Swallowed errors: many `catch { /* … */ }` blocks (recovery index writes, print cleanup, image optimisation, OCR dispose). Most are deliberate, but there is no logging.
- 8 explicit `any` usages (worker dispatch and message typing, forge digest lookup, outline walk, preload generic default).
- Performance: `PdfEngine.info()` loads every page and the outline after every mutation (O(pages) per edit); `appendContent` re-reads and scans all page content streams on every append.

## Handoff Summary
- **Intent-relevant finding**: the codebase has no linter, no formatter, no CI and no contributor docs. The two largest files, src/shared/i18n.ts (3,433 lines) and src/engine/core.ts (2,856 lines), are the main split targets. Portuguese names are spread through comments, tests, enum values in the IPC contract (`"leve"|"media"|"forte"`, `"Carta"`, `{data}`), and persisted keys (`recentes.json`, `papiro.*` localStorage, `tab_<n>` recovery ids). Renaming persisted or protocol names needs read-old/write-new compatibility to keep the "works exactly as before" boundary rule. Test baseline: typecheck could not run (no node_modules); `npm test` gave 9 pass and 10 fail out of 19 reported, because mupdf is not installed and 71 of 80 tests did not load.
- **Risks / follow-up** (bugs and risky spots, with evidence):
  1. Recovery draft overwrite (likely data loss): auto-save ids are `tab_${id}` (state.tsx:794) and tab ids restart at 1 each session (state.tsx:310). Editing a document before restoring or discarding the crash banner overwrites the previous session's `tab_1` draft (main/index.ts:400-413).
  2. Saving re-serializes the whole file with `garbage,compress,objstms` (core.ts:43, 195-204, 224-230). Any save after opening or signing a signed PDF silently invalidates existing digital signatures. `verifySignatures()` falls back to `peekBytes()` (a rewritten file) for documents over 15 MB, so it can report false "tampered" results (core.ts:1340-1343).
  3. Batch processing writes `join(outDir, name)` (engine-worker.ts:266) with no check that outDir is not the source folder, so the original PDFs can be overwritten with no warning.
  4. Owner password for permission-only protection comes from `Math.random()` (core.ts:2656-2659), which is not a cryptographic random source; the renderer's `generatePassword` correctly uses `crypto.getRandomValues`.
  5. IPC hardening: the main window has `sandbox: false` (main/index.ts:141). `read-file`, `write-file`, `check-writable`, `join-path` and `show-in-folder` accept any path from the renderer. The `engine` channel dispatches any PdfEngine method, including TypeScript-private ones such as `appendContent` (engine-worker.ts:290-291). The E2E hook runs an arbitrary module from `PAPIRO_E2E` in the installed app when `PAPIRO_E2E_PACKAGED=1` (main/index.ts:23, 174-185).
  6. Printing: `@page` size uses the first sheet's paper for the whole job (main/index.ts:558), while `scale` mode sizes each sheet per page with auto-rotate. Mixed-orientation documents are likely to clip (needs manual check). The legacy print path is kept only for E2E.
  7. Auto-save covers only the front tab (state.tsx:786-799); dirty background tabs get no recovery draft.
  8. CSV exports (tables.ts:106-109, tier1.ts:324-327) do not neutralise leading `= + - @`, which allows CSV/formula injection from untrusted PDF text opened in Excel.
  9. Engine/main error messages and generated document text are Portuguese-only (see Technical Debt Signals), so they show in Portuguese in the EN/ES UI.
  10. The ONNX models (~19 MB) are committed without Git LFS and `.gitattributes` has no `*.onnx binary` entry. There is no model-licence file next to models/ocr.
  11. CI must run on Windows or install the native dependencies: system-font fallback works only on win32 (system-fonts.ts:102), and OCR tests need the onnxruntime-node binaries and models/ocr.
