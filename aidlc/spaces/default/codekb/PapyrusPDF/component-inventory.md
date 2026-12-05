# Component Inventory — PapyrusPDF

Each heading below is a component name used verbatim by the Scope of Analysis block in reverse-engineering-timestamp.md. Line counts and file sizes are in code-structure.md, contracts in api-documentation.md, and library versions in technology-stack.md.

## Runtime Components

### Main Process
- **Location**: src/main/index.ts
- **Responsibilities**: single-instance lock and Explorer hand-off; migration of the old "Papiro PDF" profile; BrowserWindow creation (frameless, `contextIsolation: true`, `nodeIntegration: false`, `sandbox: false`); quit guard for unsaved changes; window-open and navigation blocking; all IPC handlers (dialogs, file read/write, recents, crash recovery, window controls, locale); offline HTML/Markdown → PDF; the print pipeline (`buildPrintHtml` for scale, poster, N-up and booklet, hidden print window, temp-folder cleanup); E2E hook loading.
- **Depends on**: Engine Worker (via `callEngine`), Markdown Converter, Shared i18n, Shared Print Math, Electron APIs.
- **Used by**: Preload Bridge.

### Engine Worker
- **Location**: src/main/engine-worker.ts
- **Responsibilities**: holds one `PdfEngine` per tab id; dispatches RPC by method name; "special" methods that wrap engine calls with Type 3 text recovery, file writing (docx, txt, csv, images, comment summaries, print sheets) and progress events; OCR recogniser cache (one at a time, keyed by language and quality); multi-step batch pipeline across files.
- **Depends on**: PDF Engine Core, OCR Pipeline, System Font Locator.
- **Used by**: Main Process.

### System Font Locator
- **Location**: src/main/system-fonts.ts
- **Responsibilities**: builds an index of installed Windows fonts (`reg query` of the HKLM/HKCU Fonts keys, a scan of `%WINDIR%\Fonts` and the per-user font folders); matches a PDF font name to a font file (by full name, then family and style, then weight fallbacks); caches the results. Returns `null` outside Windows.
- **Depends on**: Text and Font Services (`fontname.ts`), `child_process`, `fs`.
- **Used by**: Engine Worker (passed to `PdfEngine` as its `FontProvider`).

### Markdown Converter
- **Location**: src/main/markdown.ts
- **Responsibilities**: converts a small Markdown subset (headings, lists, tables, code blocks, quotes, inline styles, links) to escaped, print-styled HTML.
- **Depends on**: nothing.
- **Used by**: Main Process (`convert-to-pdf`).

### Preload Bridge
- **Location**: src/preload/index.ts
- **Responsibilities**: exposes `window.papiro` (40 members) through `contextBridge`; event subscription helpers that return an unsubscribe function; drag-and-drop file path lookup (`webUtils.getPathForFile`); exports the `PapiroApi` type used by the renderer.
- **Depends on**: Electron `ipcRenderer`, Shared Print Math (types).
- **Used by**: Renderer Utilities, Renderer State, Renderer Shell, Renderer Feature Commands, Page Interaction, Print Dialog.

### Renderer Shell
- **Location**: src/renderer/index.html, src/renderer/src/main.tsx, App.tsx, TitleBar.tsx, Ribbon.tsx, Sidebar.tsx, Viewer.tsx, Organizer.tsx, Thumb.tsx, Dialogs.tsx, FileBackstage.tsx, icons.tsx, BrandMark.tsx, styles.css, env.d.ts, css.d.ts
- **Responsibilities**: application layout (title bar, ribbon, tab bar, banners, status bar); keyboard shortcuts; drag-and-drop zone; continuous viewer with IntersectionObserver virtualisation; home/welcome screen with recents; page organiser with drag reordering; sidebar panels (pages, outline editor, comments, attachments, layers, search and replace); generic dialogs (prompt, password, confirm, declarative forms, signature pad, compare report); File backstage; light/dark theming.
- **Depends on**: Renderer State, Renderer Feature Commands, Page Interaction, Print Dialog, Renderer Utilities, Shared i18n.
- **Used by**: end users.

### Renderer State
- **Location**: src/renderer/src/state.tsx
- **Responsibilities**: one React context with all UI state (tabs and per-tab snapshots, current document, tool, zoom, page, layout, theme, language, OCR preferences, dialogs, busy/progress/toast); actions: open (dialog, path, drop, external), adopt, save (writability probe, then atomic write), merge, images → PDF, insert images, print, undo/redo, search, OCR, recovery restore/dismiss; auto-save every 45 s (front tab only); persists preferences to `localStorage` (`papiro.*`).
- **Depends on**: Renderer Utilities, Preload Bridge, Shared i18n.
- **Used by**: Renderer Shell, Renderer Feature Commands, Page Interaction, Print Dialog.

### Renderer Feature Commands
- **Location**: src/renderer/src/features.ts
- **Responsibilities**: dialog-driven command flows: protect/unprotect, compress with space audit, header/footer, page numbers, watermark, stamps, export images/Word/text/CSV, remove watermarks, overlay image, crop, normalise sizes, flatten, sanitise metadata, compare, batch pipelines with presets, smart LGPD redaction, Bates numbering, page labels, comment-summary export, read mode, HTML/MD → PDF, A1 signing, signature verification, automatic field detection.
- **Depends on**: Renderer State, Renderer Utilities, Preload Bridge, Shared i18n.
- **Used by**: Renderer Shell (Ribbon, Viewer, Backstage).

### Page Interaction
- **Location**: src/renderer/src/PageView.tsx
- **Responsibilities**: per-page canvas rendering at device pixel ratio; overlays for annotations, links, form fields, search hits and selection; pointer tools (select/highlight/underline/strike-out, note, free text, ink, rectangle/ellipse, line/arrow, redact, signature, stamp, overlay image, measure, link, add field, edit/add text); inline WYSIWYG text editor with font, style and alignment controls; notices about which font was used.
- **Depends on**: Renderer State, Renderer Utilities, Text and Font Services (`fontname.ts` helpers), Shared i18n.
- **Used by**: Renderer Shell (Viewer).

### Print Dialog
- **Location**: src/renderer/src/PrintDialog.tsx
- **Responsibilities**: Foxit-style print options (printer, copies, range, subset, handling mode, scale, poster, N-up, booklet, duplex, paper, orientation) with a live preview rendered from the engine; comment-summary shortcut.
- **Depends on**: Renderer State, Renderer Utilities, Shared Print Math, Shared i18n.
- **Used by**: Renderer Shell (Dialogs).

### Renderer Utilities
- **Location**: src/renderer/src/api.ts, images.ts, password.ts, tts.ts
- **Responsibilities**: typed engine proxy addressed by tab (`engine`, `engineAt(id)`, `disposeDoc`); image normalisation (EXIF rotation, BMP/GIF/WebP → PNG) and stamp drawing; password strength estimate and cryptographically random password generator; offline read-aloud using local Web Speech voices.
- **Depends on**: Preload Bridge, PDF Engine Core (types only), Shared i18n.
- **Used by**: Renderer State, Renderer Feature Commands, Page Interaction, Print Dialog, Renderer Shell.

## Engine Library Components

### PDF Engine Core
- **Location**: src/engine/core.ts, src/engine/types.ts
- **Responsibilities**: the `PdfEngine` facade: open/unlock/close, `info`, save with the cross-save undo stack, protect/unprotect/recipient copies/rasterise, optimise and audit, render, structured text with style detection and block splitting, search, annotations and redaction (manual and pattern-based), comments summary, attachments, layers, links, auto-outline, Bates numbering, page labels, forms, page operations, text editing with the font fallback chain, find and replace, image placement, crop and normalise, flatten, sanitise, outline editing, CSV/text/DOCX export, compare, header/footer, watermark, images → PDF, print SVG/PNG, OCR text layer. Also the content-stream helpers (`appendContent`, `openStates`), WinAnsi encoders and geometry utilities. types.ts defines every DTO shared with the renderer.
- **Depends on**: Text and Font Services, Digital Signatures, Document Feature Helpers, OCR Pipeline (`ocr-prep` + `Recognizer` type), mupdf.
- **Used by**: Engine Worker, test suite, build/make-icon.ts (re-exported `mupdf`).

### OCR Pipeline
- **Location**: src/engine/ocr-node.ts, ocr-paddle.ts, ocr-prep.ts
- **Responsibilities**: recogniser factory (PaddleOCR neural when models/ocr is found, else Tesseract best/fast with traineddata copied into `ocr-cache`); ONNX DBNet text detection with connected components and unclip; SVTR recognition with batched CTC decoding to word boxes; PP-LCNet orientation (0/90/180/270); pre-processing (grayscale, shadow removal, contrast normalisation, exact quarter-turn rotation, deskew within ±6° and back-mapping of word boxes).
- **Depends on**: onnxruntime-node, tesseract.js + @tesseract.js-data, mupdf, OCR Models.
- **Used by**: Engine Worker, PDF Engine Core, Text and Font Services (Type 3 recovery).

### Digital Signatures
- **Location**: src/engine/sign.ts
- **Responsibilities**: PKCS#12 parsing and signer-certificate selection; `adbe.pkcs7.detached` SHA-256 signing with a 16 KB placeholder, ByteRange patching and optional visible appearance; offline verification (digest, RSA signature over signed attributes, ByteRange coverage); `generateTestPfx` for tests.
- **Depends on**: node-forge, mupdf.
- **Used by**: PDF Engine Core, test suite.

### Text and Font Services
- **Location**: src/engine/fonts.ts, fontname.ts, type3.ts
- **Responsibilities**: font-name parsing (family, bold, italic, subset, symbolic, generic category, CSS stack, comparison key); text normalisation (NFC, PUA bullets, ligatures, invisible characters); ToUnicode CMap parsing and reuse of glyphs from embedded fonts (`originalSource`); Type 3 font inspection, inverted-FontBBox repair, and OCR-based recovery of code-to-Unicode maps with majority voting.
- **Depends on**: mupdf, OCR Pipeline (Recognizer type at run time).
- **Used by**: PDF Engine Core, System Font Locator, Page Interaction (fontname helpers only).

### Document Feature Helpers
- **Location**: src/engine/tier1.ts, forms.ts, watermarks.ts, compare.ts, tables.ts, docx.ts
- **Responsibilities**: LGPD/PII redaction patterns with CPF/CNPJ/Luhn validators and custom regex; heading-based outline detection; comment summary as Markdown, CSV or PDF; AcroForm field creation/removal and heuristic field detection; content-stream scanning and watermark detection/removal (Artifact/Watermark, OCG names, Acrobat PieceInfo, Word header heuristic, old PapyrusPDF marks); text and pixel diff between documents; span-to-column CSV extraction; WordprocessingML and ZIP writer.
- **Depends on**: mupdf, Text and Font Services (`fontname`), `node:zlib`.
- **Used by**: PDF Engine Core, test suite.

## Shared Components

### Shared i18n
- **Location**: src/shared/i18n.ts
- **Responsibilities**: `pt` dictionary (source of `I18nKey`), with `en` and `es` typed as `Record<I18nKey, string>`; `{var}` interpolation; `resolveLang` (auto from the OS locale), `localeTag`, `defaultOcrLang`, decimal and byte formatting.
- **Depends on**: nothing.
- **Used by**: Main Process, Renderer State, Renderer Shell, Renderer Feature Commands, Page Interaction, Print Dialog, Renderer Utilities.

### Shared Print Math
- **Location**: src/shared/print-types.ts
- **Responsibilities**: `PrintJobOptions` and `PrinterInfo` types, paper sizes, page-range parsing, page list resolution, paper and orientation choice, scale %, poster tile grid, N-up grid, booklet spreads.
- **Depends on**: nothing.
- **Used by**: Main Process, Print Dialog, Preload Bridge (types), test suite.

## Supporting Components

### Test Suite
- **Location**: test/*.test.ts, test/fixtures.ts, test/e2e.mjs, test/run-e2e.mjs
- **Responsibilities**: 80 Node `node:test` cases over the engine, fonts, Type 3, OCR (neural and Tesseract), signatures, forms, Tier 1/2 features, print maths and i18n; a fixture PDF generator; an Electron E2E harness (5 scenarios) driving real input events from inside the main process.
- **Depends on**: PDF Engine Core, OCR Pipeline, Digital Signatures, Text and Font Services, Document Feature Helpers, Shared i18n, Shared Print Math, Main Process (E2E hook).
- **Used by**: developers (`npm test`, `npm run e2e`); no CI.

### Build Tooling
- **Location**: package.json (`scripts`, `build`), electron.vite.config.ts, tsconfig.json, build/make-icon.ts, build/*.ico, build/icon.png
- **Responsibilities**: dev server, bundling, typecheck, NSIS packaging (x64, per-user, `.pdf` association, `asar: false`, pt-BR/en-US/es languages), vector icon generation with MuPDF.
- **Depends on**: electron-vite, Vite, electron-builder, TypeScript, PDF Engine Core (`mupdf` re-export).
- **Used by**: developers and the release process.

### OCR Models
- **Location**: models/ocr/ (det.onnx 4.7 MB, rec_latin.onnx 7.9 MB, doc_ori.onnx 6.8 MB, dict_latin.txt)
- **Responsibilities**: bundled PaddleOCR models (Apache-2.0 according to README) found at run time by `resolvePaddleModels` (env override `PAPIRO_OCR_MODELS`, `resourcesPath`, the repo, or the working directory).
- **Depends on**: nothing.
- **Used by**: OCR Pipeline; packaged through electron-builder `files`.
