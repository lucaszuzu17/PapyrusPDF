# Code Structure — PapyrusPDF

## Repository Layout

```text
PapyrusPDF/
  package.json, package-lock.json   npm manifest (scripts, electron-builder "build" block), lockfile v3
  tsconfig.json                     strict TS, ES2023, Bundler resolution, noEmit, includes src, test, vite config
  electron.vite.config.ts           main/preload externalize deps; renderer root src/renderer + React plugin
  .gitattributes, .gitignore        LF line endings; ignores node_modules, out, dist, test outputs, fixtures
  README.md, CHANGELOG.md, LICENSE  bilingual README, Keep-a-Changelog history, AGPL-3.0 text
  build/                            icon generator (make-icon.ts) + generated icon.ico, file.ico, icon.png
  docs/                             README screenshots (docs/capturas/*.png) and icon previews
  models/ocr/                       PaddleOCR ONNX models + Latin dictionary (~19 MB, committed to git)
  src/
    main/                           Electron main process + engine worker
    preload/                        contextBridge API (window.papiro)
    renderer/                       index.html + React UI (src/renderer/src)
    engine/                         UI-free PDF engine on MuPDF/ONNX/Tesseract/forge
    shared/                         i18n dictionaries, print-layout maths
  test/                             node:test suites, fixtures generator, Electron E2E harness
```

There are no workspaces, no `src/index` barrel and no path aliases. Imports are relative with explicit `.ts`/`.tsx` extensions (`allowImportingTsExtensions`). The worker is imported with the electron-vite suffix `./engine-worker.ts?nodeWorker`.

## File Classification

Line counts are from the scan at commit 3dfaf93. Files over 500 lines are marked **large**; the split candidates are listed below.

| Path | Lines | Category | Notes |
|---|---:|---|---|
| src/main/index.ts | 699 **large** | Controller/Handler + Configuration | window, 34 IPC channels, recents, recovery, HTML→PDF, print HTML builder, E2E hook |
| src/main/engine-worker.ts | 299 | Controller/Handler | worker message loop, per-tab engines, OCR recogniser cache, batch pipeline, print/export file writers |
| src/main/system-fonts.ts | 123 | Repository/DAO (system) | Windows registry (`reg query`) + font-folder scan, font matching |
| src/main/markdown.ts | 109 | Utility | minimal Markdown → HTML for printToPDF |
| src/preload/index.ts | 70 | Middleware (bridge) | `contextBridge` API and exported `PapiroApi` type |
| src/renderer/index.html | 12 | Static | CSP `default-src 'self'` |
| src/renderer/src/main.tsx | 5 | Configuration | React root |
| src/renderer/src/App.tsx | 282 | Controller (UI shell) | layout, banners, tab bar, status bar, drag/drop, keyboard shortcuts |
| src/renderer/src/state.tsx | 836 **large** | Service (app state) | React context: tabs, documents, dialogs, open/save/merge/print/OCR/recovery actions |
| src/renderer/src/features.ts | 935 **large** | Service (commands) | form-driven commands: protect, compress, header/footer, watermark, stamps, exports, batch, LGPD, Bates, labels, sign, verify |
| src/renderer/src/PageView.tsx | 804 **large** | Controller (UI) | per-page canvas, overlays, all pointer tools, inline text editor, field widgets |
| src/renderer/src/PrintDialog.tsx | 666 **large** | Controller (UI) | print options and live preview |
| src/renderer/src/Ribbon.tsx | 374 | Controller (UI) | ribbon tabs/groups/commands table |
| src/renderer/src/Sidebar.tsx | 396 | Controller (UI) | pages, outline, comments, attachments, layers, search/replace panels |
| src/renderer/src/Viewer.tsx | 326 | Controller (UI) | continuous viewer + Welcome/home screen |
| src/renderer/src/Dialogs.tsx | 262 | Controller (UI) | prompt/password/confirm/form/signature pad/compare modal |
| src/renderer/src/FileBackstage.tsx | 260 | Controller (UI) | File menu (open, create, properties, export, appearance) |
| src/renderer/src/TitleBar.tsx | 224 | Controller (UI) | frameless title bar, window buttons, theme toggle |
| src/renderer/src/Organizer.tsx | 77 | Controller (UI) | thumbnail grid, drag reorder |
| src/renderer/src/Thumb.tsx | 32 | Controller (UI) | lazy thumbnail canvas |
| src/renderer/src/api.ts | 117 | Repository (RPC proxy) | typed engine proxy over `window.papiro.engine` |
| src/renderer/src/images.ts | 120 | Utility | EXIF orientation, image normalisation, stamp drawing |
| src/renderer/src/password.ts | 61 | Utility | strength estimate, `crypto.getRandomValues` generator |
| src/renderer/src/tts.ts | 154 | Service | offline Web Speech read-aloud |
| src/renderer/src/icons.tsx, BrandMark.tsx | 117, 43 | Static/Asset | inline SVG icons and logo |
| src/renderer/src/styles.css | 710 **large** | Static/Asset | all UI styles, light/dark themes |
| src/renderer/src/env.d.ts, css.d.ts | 8, 1 | Configuration | `window.papiro` typing, CSS module typing |
| src/engine/core.ts | 2,856 **large** | Service (facade) + Model helpers | `PdfEngine` (~90 methods) + content-stream, encoding and geometry utilities |
| src/engine/types.ts | 332 | Model/Entity | all shared engine DTOs |
| src/engine/type3.ts | 728 **large** | Service | Type 3 font inspection, BBox repair, OCR-based glyph recovery |
| src/engine/sign.ts | 504 **large** | Service | PKCS#12 parse, PDF signing, signature verification, test PFX generator |
| src/engine/ocr-paddle.ts | 475 | Service | ONNX DBNet detection, SVTR recognition, CTC decoding, orientation |
| src/engine/tier1.ts | 444 | Service | redaction patterns + validators, heading outline, comment summary exports |
| src/engine/fonts.ts | 359 | Service | ToUnicode parsing, embedded-font glyph reuse |
| src/engine/ocr-prep.ts | 344 | Utility | grayscale, shadow removal, contrast, rotation, deskew |
| src/engine/watermarks.ts | 253 | Service | content-stream scanner, watermark detection/removal |
| src/engine/docx.ts | 246 | Utility | WordprocessingML writer + minimal ZIP/unzip |
| src/engine/forms.ts | 234 | Service | AcroForm field creation/removal, heuristic field detection |
| src/engine/compare.ts | 123 | Service | LCS text diff + pixel diff |
| src/engine/tables.ts | 122 | Utility | text spans → CSV rows |
| src/engine/fontname.ts | 102 | Utility | font-name parsing, normalisation (shared with renderer) |
| src/engine/ocr-node.ts | 97 | Service (router) | chooses Paddle vs Tesseract, prepares Tesseract data |
| src/shared/i18n.ts | 3,433 **large** | Configuration (data) | pt/en/es dictionaries (~1,130 keys each), locale helpers |
| src/shared/print-types.ts | 261 | Model + Utility | print option types and pure layout maths |
| build/make-icon.ts | 393 | Utility (tooling) | draws icons with MuPDF |
| test/*.test.ts (12 files) | 47–421 | Test | 80 `node:test` cases |
| test/e2e.mjs, run-e2e.mjs | 635, 26 | Test (E2E) | in-process Electron UI automation |
| test/fixtures.ts | 136 | Test (fixture generator) | writes test/fixtures/*.pdf |

## Code Patterns

- **Facade + feature modules**: `PdfEngine` exposes everything and delegates to pure modules. Most helpers take a `mupdf.PDFDocument` and plain data (`forms.addFormField(doc, spec)`, `watermarks.removePageWatermarks(doc, i)`).
- **Undoable operation wrapper**: every mutation runs through `op(name, fn)` (MuPDF journal `beginOperation`/`endOperation`). Operation names are Portuguese strings (for example "Editar texto"). They are internal labels, not shown to users.
- **Info-return convention**: mutating engine methods return `DocInfo`, or `{ …, info: DocInfo }`. The renderer's `mutate(label, fn)` applies either shape.
- **Content appending**: new page content is wrapped in `q … Q` with the inverse page transform, so callers can draw in MuPDF page space (top-left origin, y down). `openStates` closes unbalanced `q`s left by malformed content first.
- **Cache-avoidance via scratch documents**: fonts and images are added through a temporary `PDFDocument` and grafted in (`liveImage`, `systemSource`), so MuPDF's internal caches do not return objects that an undo has removed.
- **React context as a single store**: `AppProvider` holds all state plus action callbacks. Feature commands receive the whole context (`type App = ReturnType<typeof useApp>`). Refs (`docRef`, `tabsRef`, `tRef`) avoid stale closures.
- **Form-driven commands**: `askForm({ fields, validate })` declarative dialogs (FormField with `showIf`, `note`, `action`) build almost every feature UI in features.ts.
- **Error handling**: the engine throws `Error` with human-readable Portuguese messages. `task()` in state.tsx catches them and shows a toast (`common.errorPrefix`). Main IPC handlers mostly let errors propagate. Many best-effort `catch {}` blocks have no logging.
- **Naming**: camelCase/PascalCase in English for most identifiers. Portuguese appears in comments, test titles, some enum values, template tokens and persisted keys (inventory in code-quality-assessment.md).

## Split Candidates (feeds scope item S3)

| File | Suggested seams (from the method groups that exist today) |
|---|---|
| src/shared/i18n.ts | `i18n/index.ts` (helpers, `translate`, `I18nKey`) + `i18n/pt.ts`, `i18n/en.ts`, `i18n/es.ts`; optionally split by key prefix (main, state, feat, print, pv, side, ribbon) |
| src/engine/core.ts | `document` (open/unlock/save/undo/redo/protect/export), `render-text` (render, pageText, search, splitTextBlocks), `annotations` (annotations, redaction, comments), `attachments-layers-links`, `page-ops` (rotate, delete, reorder, insert, extract, split, crop, normalize, labels, Bates), `text-edit` (editText, replaceText, font sources), `decorate` (header/footer, watermark, images), `export` (text, docx, csv, compare), `print`, `ocr`, and `content-utils` (appendContent, openStates, encoders, geometry) |
| src/renderer/src/features.ts | one module per command group (protect, optimise, decorate, export, batch, redact, bates/labels, sign/verify, forms) |
| src/renderer/src/state.tsx | tabs/documents, dialogs, file actions, OCR/search, preferences, recovery hooks |
| src/renderer/src/PageView.tsx | rendering/canvas, text selection, pointer tools, inline text editor, form widgets |
| src/main/index.ts | window lifecycle, file IPC, recents, recovery, html-to-pdf, print (`buildPrintHtml`), e2e hooks |
| src/renderer/src/PrintDialog.tsx | options panel vs preview renderer |
| src/engine/type3.ts, sign.ts | parse vs recover; sign vs verify |

Internal dependency edges are in dependencies.md, and each component's responsibilities are in component-inventory.md.
