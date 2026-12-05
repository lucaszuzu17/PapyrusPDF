# Code Quality Assessment — PapyrusPDF

Assessed at commit 3dfaf93 (2026-11-29). File sizes are in code-structure.md; components are in component-inventory.md.

## Summary

| Area | Rating | Evidence |
|---|---|---|
| Naming clarity | fair | English identifiers in most code; Portuguese comments, test titles, protocol values and persisted keys; legacy "papiro" brand everywhere internally |
| Function size | poor | `applyTextEdit` ~180 lines, `buildPrintHtml` ~115, `batchProcess` ~95, `docxPage` ~110; `PdfEngine` has ~90 methods in one class |
| Error handling | fair | errors propagate to a single toast handler; operations roll back (`abandonOperation`); many silent `catch {}`; error text is Portuguese only |
| Test presence | good (on paper) / unverified (today) | 80 tests across engine, OCR, signatures, forms, print, i18n + E2E harness; only 9 ran in the baseline (see below) |
| Duplication | fair | three WinAnsi encoders, two CSV escapers, two content-stream scanners, duplicated N-up ordering |
| Dead code | fair | 4 unused functions (see Technical Debt) |
| Tooling / automation | poor | no linter, formatter, coverage or CI |

## Test Baseline (run before any change, as requested)

Environment: Windows 11, Node v24.22.3, unchanged working tree at 3dfaf93, **`node_modules/` absent**. Nothing was installed.

| Command | Exit | Result |
|---|---|---|
| `npm run typecheck` | 1 | **Could not run**: `'tsc' is not recognized as an internal or external command`. TypeScript is a dev dependency and node_modules is missing. |
| `npm test` | 1 | Runner summary: **tests 19, pass 9, fail 10, skipped 0, cancelled 0, todo 0** (~277 ms). |

Details of `npm test`:
- **Passed (9)**: all 4 tests in test/i18n.test.ts (language resolution, locale formatting, identical non-empty key sets in pt/en/es, translated password-strength labels) and all 5 in test/print.test.ts (range parsing, page resolution, scale/auto-rotation, poster grid, booklet/N-up). These modules have no third-party imports.
- **Failed (10)**: every other test file failed to load with `ERR_MODULE_NOT_FOUND: Cannot find package 'mupdf' imported from src/engine/core.ts`. The files are engine, features, new-features, ocr-neural, pacote-a, protecao, review, text-editing, tier1 and tier2. Node counts each file as one failed test, so **71 of the 80 declared test cases never executed**.
- Interpretation: this is an environment baseline (dependencies not installed), not evidence of a code defect. A meaningful functional baseline needs `npm ci` first. That step is not in this scan's brief and was not done. Coverage percentage: not measurable (no tool configured).

## Test Coverage

- **Unit/integration**: 12 `node:test` files, 80 cases. By area: engine basics 4, features (protection, compression, headers, watermark) 5, review tools 9, "pacote A" (fonts, recents, OCR) 10, protection/recipient copies 9, text editing 10, new features 9, Tier 1 (redaction, Bates, labels, comments, attachments, layers, links) 7, Tier 2 (A1 signing/verification, forms, HTML→PDF) 5, i18n 4, print 5, neural OCR 3. Tests build their PDFs with MuPDF in code (no binary fixtures are checked in), and some run real OCR (models/ocr plus Tesseract data).
- **E2E**: test/e2e.mjs (635 lines) runs inside the main process when `PAPIRO_E2E` is set, with 5 scenarios (`amostra`, `formulario`, `escaneado`, `amostra/recursos`, `amostra/abas`), real input events and screenshots in test/e2e-out. It finds buttons **by their Portuguese label text**, so it is tied to the pt UI.
- **Not covered by tests**: renderer React components and state (no DOM/component tests); main-process IPC handlers other than through E2E; batch path collisions; recovery id reuse; mixed-orientation printing; CSV injection.
- **Coverage config**: none (no `--experimental-test-coverage`, c8 or thresholds).
- **Test naming**: file names partly Portuguese (`pacote-a`, `protecao`); all test titles and assertion messages are Portuguese.

## Linting and Formatting

- No ESLint, Prettier, EditorConfig or `lint` script. The code style is consistent by hand (2-space indent, double quotes, semicolons, trailing commas, long lines up to ~200 characters).
- 8 `// eslint-disable-line react-hooks/exhaustive-deps` comments (Viewer ×4, state, PageView, PrintDialog, Thumb) assume a React-hooks lint rule that is not installed. Several of them hide real stale-closure risks; they should be reviewed when the linter is added.
- 8 explicit `any` (worker dispatch and message, forge digest lookup ×2, outline walk, preload generic default).
- Strict TypeScript is on, but it could not be verified in the baseline.

## CI/CD

- **CI**: none. No `.github/workflows`, so no checks on pull requests (scope item S2).
- **CD/release**: manual `npm run dist` → `dist/PapyrusPDF-Setup-<v>.exe`; `npm run e2e:dist` tests the unpacked build. No code signing (Windows SmartScreen will warn), no auto-update, no published checksums.
- **CI constraints to plan for**: Windows runner (system-font fallback is win32-only; the E2E suite drives a Windows Electron window); native `onnxruntime-node`; ~19 MB of models in the checkout; OCR tests are CPU-heavy (expect minutes, not seconds).

## Documentation Quality

- **README.md**: strong user-facing content in EN and PT-BR (features, screenshots, install, shortcuts, development commands, architecture tree, known limitations, credits table).
- **CHANGELOG.md**: maintained, Keep-a-Changelog style.
- **Missing for contributors** (scope item S1): CONTRIBUTING (setup, `npm ci`, how to run unit and E2E tests, branch/PR rules), architecture document (process model, IPC contract, engine design), SECURITY policy, CODE_OF_CONDUCT, issue/PR templates, a NOTICE for the bundled models.
- **Inline docs**: ~777 comment lines in src, with good JSDoc on engine methods, but almost entirely Portuguese.

## Large Files (over 500 lines; split targets for S3)

| File | Lines | Why it is large |
|---|---:|---|
| src/shared/i18n.ts | 3,433 | three full dictionaries (~1,130 keys each) in one file |
| src/engine/core.ts | 2,856 | `PdfEngine` god class plus encoders and geometry utilities |
| src/renderer/src/features.ts | 935 | ~35 command flows in one module |
| src/renderer/src/state.tsx | 836 | whole app store plus every action |
| src/renderer/src/PageView.tsx | 804 | rendering, every pointer tool, inline editor, field widgets |
| src/engine/type3.ts | 728 | inspection, repair and recovery |
| src/renderer/src/styles.css | 710 | all styles |
| src/main/index.ts | 699 | window, IPC, recents, recovery, HTML→PDF, print layout, E2E |
| src/renderer/src/PrintDialog.tsx | 666 | options plus preview |
| test/e2e.mjs | 635 | all E2E scenarios |
| src/engine/sign.ts | 504 | signing plus verification |

Suggested seams for each file are in code-structure.md, "Split Candidates".

## Portuguese and Legacy Identifiers (inventory for S4)

Renaming these must keep behaviour identical (scope boundary rule), so persisted and protocol names need compatibility handling.

| Kind | Examples (location) | Rename impact |
|---|---|---|
| Comments and JSDoc | nearly all of src (~777 lines), test/*.ts, build/make-icon.ts, .gitignore comments | free; no behaviour change |
| Test titles and messages | all 80 `test("…")` titles, assertion messages, E2E log lines (`PASSOU`, `FALHOU`) | run-e2e.mjs matches the literal `PASSOU`, so update both together |
| File names | test/pacote-a.test.ts, test/protecao.test.ts; fixtures `amostra.pdf`, `formulario.pdf`, `escaneado.pdf`; docs/capturas/*.png, docs/icone-programa.png, docs/icone-arquivo.png | update the package.json `test` script, run-e2e.mjs and README image links |
| IPC/engine protocol values | `"nenhuma"\|"leve"\|"media"\|"forte"` (types.ts, core.ts, features.ts, engine-worker.ts), `"Carta"` (normalize, image page), `"imagem"`, watermark colour keys `cinza/vermelho/azul`, stamp ids `aprovado…cancelado` | change producer and consumer together; no persisted use found except the stamp name |
| User-visible template tokens | `{data}`, `{arquivo}` (header/footer), `{tipo}` (redaction overlay) | users type these; keep the old tokens as aliases when adding English ones |
| Persisted keys and files | `userData/recentes.json`; localStorage `papiro.signature`, `papiro.layout`, `papiro.readMode`, `papiro.ocrLang`, `papiro.uiLang`, `papiro.theme`, `papiro.ocrQuality`, `papiro.ocrCleanup`, `papiro.stampName`; recovery ids `tab_<n>` | **migration needed** (read old, write new), otherwise users lose recents, preferences and their saved signature |
| Brand leftovers | `window.papiro`, `PapiroApi`, env `PAPIRO_E2E`, `PAPIRO_E2E_PACKAGED`, `PAPIRO_E2E_CASE`, `PAPIRO_OCR_MODELS`; PDF resource names `PapiroF*`, `PapiroGS*`/`PapiroGR*`, `PapiroIm*`, `PapiroS*`; temp prefixes `papiro-print-`, `papiro-html2pdf-`; `application/x-papiro-page`; package name `papiro-pdf`, appId `local.papiro.pdf` | `PapiroGS` is **detected by watermark removal** in existing documents (watermarks.ts:239), so keep recognising it. Changing appId changes the Windows identity and the installer upgrade path; this is a product decision |
| Internal operation labels | `op("Editar texto")`, `op("Marca d'água")`, … (core.ts) and worker progress labels | not shown in the UI; free to rename |

## Hard-coded Portuguese User-Facing Text (i18n gaps)

These strings bypass src/shared/i18n.ts and appear in Portuguese in the EN and ES UI. This is a bug class and fits S5. It does not change the set of UI languages, which is out of scope.
- ~33 `throw new Error("…")` messages in core.ts, sign.ts, ocr-node.ts, ocr-paddle.ts, tier1.ts and engine-worker.ts, shown through `task()` toasts (for example "Senha incorreta.", "Arquivo protegido por senha.", "Método desconhecido").
- Signature verification `note` text (sign.ts:417-431) shown verbatim in the verify dialog (features.ts:915).
- Generated document content: recipient copy "Cópia de …"/"Cópia exclusiva de … — não redistribuir" (core.ts:286-288); signature appearance "ASSINADO DIGITALMENTE", "Data:", "Motivo:", "Local:" (sign.ts:182-189); comment summary MD/CSV/PDF headings and kind labels (tier1.ts:283-441); CSV page separator "--- Página N ---" (tables.ts:117); layer fallback name "Camada N"; outline "(sem título)"; combobox defaults "Opção 1/2"; all dates use `toLocaleDateString("pt-BR")`.
- Renderer: the PrintDialog default file name `_comentarios.pdf` (PrintDialog.tsx:176); `PAPER_MM` labels (print-types.ts:66-72); markdown.ts `lang="pt-BR"` and default title "Documento".

## Technical Debt

- **Duplication**: WinAnsi/CP1252 encoding in core.ts (`winAnsiByte`, `winAnsiHex`, CP1252 table), sign.ts (`winAnsiHexSimple`, which has no CP1252 table, so "–" and "’" in reasons or names become "?") and tier1.ts (`winAnsiSafeHex` with a second CP1252 copy); CSV escaping in tables.ts and tier1.ts; q/Q content scanners `openStates` (core.ts) and `scanContent` (watermarks.ts); N-up ordering in main/index.ts and PrintDialog.tsx.
- **Dead code**: core.ts `winAnsiHex`, `textWidth`, private `b14()`; ocr-prep.ts `preprocessPixmapForOcr`. sign.ts `generateTestPfx` is a test helper shipped in production code.
- **Silent failures**: `catch {}` with no logging in recovery index writes, print cleanup, the image optimiser, OCR dispose, worker recogniser dispose, recent-list reads. These are intentional best-effort, but they make field diagnosis hard (there is no log file).
- **Performance**: `PdfEngine.info()` loads every page and the outline after every mutation; `appendContent` reads and tokenises all page content streams on every append; `search()` with recovered Type 3 fonts rebuilds the page text per page; renders move full RGBA buffers over two IPC hops (worker transfer, then a structured clone to the renderer).
- **Type-only import cycles** between core.ts and type3/ocr modules (see dependencies.md).

## Bugs and Risky Spots Found

Severity is the scanner's judgement. "Confirmed" means read in the code path; "Likely" means the reasoning is strong but it was not reproduced.

| ID | Severity | Status | Finding | Evidence |
|---|---|---|---|---|
| R1 | High | Confirmed | **Crash-recovery draft overwritten.** Auto-save ids are `tab_<id>` and tab ids restart at 1 every session. If the recovery banner is neither restored nor discarded and the user edits a document for 45 s, the new `tab_1` draft replaces the crashed session's `tab_1` draft. | state.tsx:310, 794; main/index.ts:400-413 |
| R2 | High | Confirmed | **Saving invalidates digital signatures.** Every save is a full rewrite (`garbage,compress,objstms`), so after signing (or opening a signed PDF) any later save silently breaks the signatures. `verifySignatures()` uses `baselineBytes`, which after a save is the re-serialised file, or `peekBytes()` for documents over 15 MB; both can report "tampered" for a file that is intact on disk. | core.ts:43, 195-204, 224-230, 1340-1343 |
| R3 | High | Confirmed | **Batch output can overwrite the source PDFs.** The output path is `join(outDir, basename)` with no check that outDir differs from each source folder and no prompt before overwriting. | engine-worker.ts:266-267; features.ts:565 |
| R4 | Medium | Confirmed | **Weak random owner password.** `randomPassword()` uses `Math.random()` for the owner password that enforces permissions; it should use `crypto.randomBytes` or `getRandomValues`. | core.ts:258, 2656-2659 |
| R5 | Medium | Confirmed | **Broad IPC surface.** `sandbox: false`; `read-file`, `write-file`, `check-writable`, `join-path` and `show-in-folder` accept any path; the `engine` RPC reaches every PdfEngine method including TypeScript-private ones; no argument validation. Exploitation needs a renderer compromise (CSP and no remote content lower the likelihood). | main/index.ts:141, 219-284; engine-worker.ts:290-291 |
| R6 | Medium | Confirmed | **E2E hook shipped in production.** With `PAPIRO_E2E=<module>` and `PAPIRO_E2E_PACKAGED=1`, the installed app imports and runs that module in the main process with full privileges. | main/index.ts:23, 174-185 |
| R7 | Medium | Likely | **Mixed-orientation print clipping.** `@page` size is taken from the first sheet for the whole job, while "scale" mode sizes each sheet div from its own page (auto-rotate). Documents that mix portrait and landscape pages may print clipped or rotated wrongly after the first sheet. | main/index.ts:465-492, 558 |
| R8 | Medium | Confirmed | **Background tabs get no recovery draft.** The auto-save interval only saves the front tab. | state.tsx:786-799 |
| R9 | Medium | Confirmed | **CSV/formula injection.** CSV exports do not neutralise cells starting with `=`, `+`, `-` or `@`, so text from an untrusted PDF can become an Excel formula. | tables.ts:106-109; tier1.ts:324-327 |
| R10 | Medium | Confirmed | **Portuguese-only engine messages and generated text** in the EN/ES UI (inventory above). | core.ts, sign.ts, tier1.ts, tables.ts |
| R11 | Low | Confirmed | **Worker crash is fatal for all tabs.** After `error`/`exit` the engine is marked dead and never restarted; the user must restart the app and loses unsaved work in every tab. | main/index.ts:86-95 |
| R12 | Low | Likely | **Signature of encrypted PDFs.** `signPdfBytes` re-saves an authenticated encrypted document and then searches the raw bytes for the `/Contents <AAAA…>` placeholder. If MuPDF encrypts that string, signing fails with "Falha interna…". | sign.ts:113-115, 230-240 |
| R13 | Low | Confirmed | **Verification picks the leaf certificate by CN heuristics**, not by the SignerInfo issuer/serial. With several certificates sharing a CN it may report the wrong signer or fail the RSA check. Status "valid" means integrity only (no chain or revocation check), as README states. | sign.ts:357-365 |
| R14 | Low | Confirmed | **Pattern matches map string offsets to `chars[]` indices.** This is correct only while each char entry is one UTF-16 unit; astral or multi-unit entries shift the redaction rectangles. | tier1.ts:164-168; forms.ts:179, 195 |
| R15 | Low | Confirmed | **Models committed without Git LFS**, no `*.onnx binary` rule in .gitattributes, and no NOTICE/licence file for the Apache-2.0 models. | .gitattributes; models/ocr |
| R16 | Low | Confirmed | **Unsigned installer, no update channel**; releases are built by hand. | package.json `build` |

## Recommendations (inputs to later stages, not decisions)

1. Install dependencies (`npm ci`) and re-run `npm run typecheck` and `npm test` to get the functional baseline that D3 needs.
2. Add ESLint (typescript-eslint, react-hooks) and Prettier configured to match today's style, then a `lint` script (S3).
3. Add a GitHub Actions workflow on `windows-latest` with Node 24 that runs `npm ci`, typecheck, lint and test, with E2E optional or nightly because it needs a desktop session (S2).
4. Add CONTRIBUTING.md (EN and PT-BR), an architecture document built from architecture.md and api-documentation.md, SECURITY.md, and a NOTICE for the models (S1).
5. Fix R1 to R4 and R9 as review-found bugs (S5) before the renames; each needs a regression test.
6. Do the renames in this order: comments → test titles/files → internal labels → protocol values → persisted keys (with migration) (S4).
