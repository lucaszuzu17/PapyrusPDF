# Changelog

All notable changes to **PapyrusPDF** are documented in this file.

## [1.2.0] — 2026-12-31

A performance, durability, and security release focused on multi-thousand-page PDFs on everyday Windows laptops. Opening a 5,000-page document drops from ~12–13 seconds to ~250 ms (warm) / ~1.1 s (cold), scrolling runs in O(log N) with constant DOM size, OCR throughput doubles on CPU without blocking other tabs, crash recovery writes zero-copy directly from the worker with atomic durability, and permanent redaction/offline isolation are hardened.

### Added
- **Virtualized viewer and thumbnail sidebar (`src/renderer/src/viewer/layout-index.ts`, `Viewer.tsx`, `PagesPanel.tsx`):** `Float64Array` prefix-sum layout index with binary search, variable-height virtualization for large documents, active-page pinning for edits/selection/focus, row-anchored zoom without gap drift, and bounded pre-IPC render queuing.
- **Priority worker scheduler and byte-bounded render cache (`src/main/worker-scheduler.ts`, `src/main/render-cache.ts`):** 4-lane scheduling (`urgent > interactive > normal > background`) with aging anti-starvation, per-document write barriers, safe coalescing, and a 64 MiB LRU render cache keyed by `(docId, docGen, contentRev, layerRev, page, scaleKey)`.
- **Dedicated OCR worker pool, per-tab non-blocking OCR, and Cancel OCR (`src/main/ocr-pool.ts`, `src/main/ocr-worker.ts`):** runs PP-OCRv5/ONNX and Tesseract off the MuPDF thread with lazy module loading, 60-second idle auto-unload, width-adaptive recognition batching, fast 72 DPI orientation probing, a **Cancel OCR** button in the progress pill, and graceful pool shutdown on app exit.
- **Honest auto-recovery notifications and atomic draft adoption:** users are notified in EN/PT/ES when a document exceeds the 25 MB recovery limit or a draft write fails; restoring a draft atomically transfers ownership on disk without bouncing PDF bytes through renderer IPC.
- **Signature trust clarity and batch signature reporting:** verification explicitly distinguishes content integrity from unverified offline certificate trust and reports expired certificates; batch workflows report signed files whose signatures were invalidated.

### Changed
- **Non-blocking document opening (`src/renderer/src/state/use-tabs.ts`):** deferred scanned-page detection (`needsOcr` early exit at 20 characters) and recent-file persistence off the first-paint critical path, and code-split heavy renderer dialogs (`Dialogs`, `FileBackstage`, `Organizer`) with `React.lazy`.
- **Zero-copy recovery drafting (`src/engine/topics/save.ts`, `src/main/recovery-store.ts`):** signed incremental PDFs over 25 MB skip recovery in O(1) without serializing; unsigned PDFs check exact serialized length before copying and write directly from the worker to unique `fsync`'d temp files with per-directory `index.json` locking and `EBUSY`/`EPERM` retries.
- **Memory reclamation across tab lifecycles:** offscreen page canvases and text layers are released, `close()` clears MuPDF refs and empties the MuPDF store, system font buffers are deduplicated under a byte cap, and `append-changes.ts` compares streams without 4× copies.
- **Test suite and bilingual architecture docs:** expanded from 256 to **327 unit and regression tests** (44 suites) with `build/check-no-test-hook.ts` enforced on every `npm run build`, and updated `docs/ARCHITECTURE.md` / `docs/ARCHITECTURE.pt-BR.md`.

### Fixed
- **Permanent redaction data leak (`src/engine/topics/annotations.ts`):** applying redactions now physically removes overlapping `/AcroForm` widget fields, `Text`/`Highlight`/`Popup` annotations, and `Link` URIs in addition to vector text, OCR text, and image pixels.
- **Recovery store resilience and batch collisions (`src/main/recovery-store.ts`, `src/main/batch-output.ts`):** transient `EBUSY`/`EACCES` errors when reading `index.json` no longer wipe drafts from other sessions; batch saves retry on `EEXIST` collisions instead of failing.
- **OCR error propagation and clean exit (`src/main/engine-worker-ops.ts`, `src/main/engine-thread.ts`):** non-cancel OCR errors (such as pixmap limit rejections) are no longer masked as cancellations, and quitting during or immediately after OCR shuts down native ONNX sessions cleanly.
- **Signature policy gaps (`src/shared/signature-policy.ts`, `src/engine/topics/protection.ts`):** `ocrPages`/`ocrPage` now trigger rewrite warnings on signed PDFs, and copy-only protected exports use `peekBytes()` so an open signed document's incremental state stays intact.

### Security
- **HTML/Markdown → PDF and print isolation (`src/main/window-policy.ts`, `src/main/html-to-pdf.ts`, `src/main/print.ts`):** strict URL allowlist blocking arbitrary `file:///` reads and outbound UNC/SMB requests, shared offline session with `javascript: false`, navigation/redirect/permission denies, Markdown link scheme sanitization, and leftover temp-folder cleanup.
- **IPC sender validation and user-chosen path authorization (`src/main/path-auth.ts`, `src/main/ipc-args.ts`):** main-process IPC handlers validate `e.sender` against the main window and enforce user-authorized file/directory paths (including private preload drag-drop registration and Windows reserved device-name rejection).
- **Pre-allocation pixmap and concurrency limits (`src/engine/render-limits.ts`, `src/shared/engine-actions.ts`):** enforces pixel/dimension/scale/DPI ceilings before MuPDF `Pixmap` allocation (preserving high-DPI printing up to 600 DPI A3 and 6× zoom at 2× DPR) and caps concurrent hidden conversion/print windows.

## [1.1.0] — 2026-12-05

An engineering release: the whole app was reviewed, made safer, reorganised and documented. No feature was removed, and settings, recent files and the saved signature of 1.0.2 keep working.

### Added
- **Signed PDFs keep their signatures when saved:** changes are appended to the signed file, so earlier signatures stay valid. Actions that would break a signature (deleting or rotating pages, redaction, editing text, protection and others) warn first.
- **Crash recovery for every tab:** every tab with unsaved changes gets a recovery draft, not only the front one. A restored draft opens as unsaved, so closing it asks before losing work.
- **Messages in your language:** errors and notes from the PDF engine now follow the app's language (Portuguese, English, Spanish).
- **Documentation:** architecture, contributing, releasing, security and code of conduct guides, in English and Portuguese.

### Fixed
- Batch runs no longer overwrite a result that has the same name as another.
- Edits to a signed PDF were lost when it was saved after an auto-save draft, a compressed copy or a space audit.
- Signed files over about 16 MB were reported as changed after signing.
- A signature that leaves out part of the file is no longer reported as valid.
- Undo and redo across a save of a signed PDF no longer break its signature.
- Pencil and highlighter strokes were cut short when the app was busy.
- CSV exports no longer let a cell run as a spreadsheet formula.

### Security
- Every window runs sandboxed, file calls are checked in the main process, and only a fixed list of engine actions can be called.
- Generated passwords use the system's secure random numbers.
- The click-through test hook exists only in the test build, never in the published installer.
- The app stays 100% offline: no network connection and no telemetry.

### Changed
- Code, comments and tests are in English, and large files were split into smaller modules.
- Every pull request is checked on GitHub: type check, lint, format, 256 tests with coverage, and the build.

## [1.0.2] — 2026-11-26

### Fixed
- **Home Screen `Appearance` Button (`src/renderer/src/Viewer.tsx`, `FileBackstage.tsx`, `state.tsx`)**:
  - Clicking **Appearance** on the Start / Home screen now opens the `File` Backstage directly on the **Appearance & Language** section instead of defaulting to **Open / Recent Documents**.

## [1.0.1] — 2026-11-26

### Added
- **Foxit-Style Integrated Top Title Bar (`src/renderer/src/TitleBar.tsx`)**:
  - Replaced the standard OS window chrome (`titleBarStyle: "hidden"`) with a unified custom top title bar in the **Monogram P** palette (`#1E242B` charcoal, `#F6ECDC` cream, `#D4A24C` antique gold, `#C93B2B` crimson).
  - Left: **PapyrusPDF** brand icon, Quick Access Toolbar (**Open, Save, Print, Save As, Merge, Undo, Redo, Select/Hand toggle**), and **Start** (Home) button.
  - Center: Integrated **Search** bar for instant document search (`Enter` / `Shift+Enter`, live match counter `1/N`, next/previous buttons, and clear).
  - Right: 1-click **Day/Night theme toggle**, **Language** selector, and custom native-style **Minimize / Maximize-Restore / Close** window controls.
  - Cleaned up the Ribbon tab strip beneath the title bar (`File` in crimson `#C93B2B` + clean tabs + collapse toggle) and aligned `File` Backstage and modals cleanly below the 38px title bar.

### Fixed
- **Day/Night Theme Toggle Requiring 2 Clicks (`src/renderer/src/state.tsx`)**:
  - Added reactive `resolvedTheme` tracking `prefers-color-scheme` and `toggleTheme()`, so clicking the sun/moon icon always switches immediately in **1 click** between Light and Dark mode (`System Auto` remains selectable in `File → Appearance`).
  - Fixed dark-mode CSS rules (`.form-error` and `.cmp-list`) to honor explicit `data-theme="light"` / `data-theme="dark"` overrides.

## [1.0.0] — 2026-11-26

### Added
- **Brand-New Visual Identity & Vector Icons (`build/make-icon.ts`)**:
  - Redesigned app icon (`icon.ico` / `icon.png`) featuring the folded-ribbon **Monogram P** on deep charcoal (`#1E242B`), parchment cream (`#F6ECDC`), antique gold (`#D4A24C`), and crimson (`#C93B2B`).
  - Redesigned `.pdf` file-association icon (`file.ico`) with a warm parchment sheet, antique gold dog-ear fold, protruding crimson `PDF` side ribbon tag, and matching folded-ribbon monogram `P`.
- **Foxit-Inspired Workspace UI & Icon 2 Theme**:
  - Redesigned **Ribbon** with vector Monogram P brand mark, Quick Access Toolbar (Save, Undo, Redo, Print), crimson **File** button, dedicated **View** tab, quick theme switcher, language selector, and collapsible ribbon toggle.
  - New full-screen **File Backstage** (`Open / Recent Documents`, `Create`, `Properties`, `Save / Save As`, `Print`, `Export`, `PDF Optimizer`, `Action Wizard`, `Close`, and `Appearance` with **System / Light Parchment / Dark Charcoal** theme cards).
  - New **Start / Home Screen** accessible from a pinned 🏠 Home tab in the tab bar: **Quick Tools** cards (*Edit PDF*, *Merge PDF*, *Create from Images*, *Batch Wizard*), Windows *Set as Default* shortcut (`ms-settings:defaultapps`), and searchable Recent Documents list/grid with `.pdf` badges.
  - Upgraded **Status Bar** with first/last page navigation (`|<` `<` `page / N` `>` `>|`) and continuous Zoom slider.
- **Full Foxit-Style Print Dialog with Live Interactive Preview (`Ctrl+P`)**:
  - Real Windows printer selection, `Copies`, `Collate`, `Print in grayscale`, `Print as image (300 DPI)`, `Show page border`, and native `System Dialog / Properties` fallback.
  - **Print Range**: Current view, Current page, All pages, Custom ranges (`1,5-9,12`), Subset (all / odd / even), and Reverse pages.
  - **4 Print Handling Modes**: **Scale** (`None 100%`, `Fit`, `Shrink`, `Custom %`, `Choose paper by PDF page size`), **Tile Large Pages / Poster** (scale %, overlap mm, cut marks, and live dashed tile grid preview), **Multiple Pages Per Sheet** (`2, 4, 6, 9, 16` N-up with page order & borders), and **Booklet** (saddle-stitch front/back & left/right binding).
  - **Duplex** (flip on long/short edge), **Auto-Rotate**, **Auto-Center**, **Orientation**, **Paper Size** (`A4`, `Letter`, `A3`, `Legal`, `A5`), **Print What** (`Document & markups` / `Document only`), and **Summarize Comments**.
  - **Live Preview Panel** displaying real-time `Zoom (%)`, `Document (cm)`, `Paper (cm)`, rendered page/sheet preview, and page slider.

### Fixed
- **Editing & Erasing Text on Scanned / Rasterized PDFs After OCR** (e.g., rasterized carrier bills and scanned documents):
  - Fixed a `TypeError` crash in `simpleWidths()` (`src/engine/fonts.ts`) when inspecting Base-14 fonts without a `/FontDescriptor` (such as OCR's invisible text layer), which previously caused `editText` to roll back silently.
  - Added automatic image-backed text detection in `applyTextEdit()` (`src/engine/core.ts`): when `REDACT_TEXT_REMOVE` removes only an invisible OCR text layer (`3 Tr`) while raster text pixels remain underneath, PapyrusPDF samples the local perimeter background color (white, gray, or dark colored headers), paints a clean background patch before writing the new text (or cleanly erases it when emptied), and auto-adjusts dark-background text contrast.

## [0.6.0] — 2026-11-25

### Added
- **Offline Neural OCR Engine (PaddleOCR PP-OCRv4/v5 ONNX + Advanced Cleanup)**:
  - Bundled `onnxruntime-node` with Apache-2.0 PP-OCRv4 DBNet++ text detection, PP-OCRv5 Latin SVTR text recognition (Portuguese, English, Spanish, and 29 other Latin languages simultaneously), and PP-LCNet document orientation classification (**19.4 MB total**, 100% offline).
  - **Automatic 0° / 90° / 180° / 270° page orientation**: detects sideways and upside-down scans, rotates the PDF page upright atomically inside the same `Ctrl+Z` undo step, and aligns word-level invisible text boxes using CTC time-step positions.
  - **Local uneven-shadow removal**: block-max background estimation + 2D integral-image smoothing + background division flattens heavy camera-photo shadow gradients before recognition, paired with adaptive contrast normalization and fine `±6°` projection-profile deskew.
  - Added OCR engine selector in the Ribbon (**Neural PP-OCRv5** default, **Tesseract High Accuracy**, and **Tesseract Fast**), with automatic fallback to Tesseract if ONNX models are unavailable.
- **Multi-Language Interface (English, Spanish & Portuguese + System Auto-Detection)**:
  - Automatically follows the Windows OS language (`pt*` → Portuguese, `es*` → Spanish, all others → English), with a live language switcher in the Ribbon tab bar (`System`, `Português`, `English`, `Español`).
  - Localized all UI tabs, dialogs, notifications, stamps, password strength hints, native Electron Open/Save/Quit dialogs, default OCR language, TTS voice selection, and multi-language NSIS installer (`en_US`, `pt_BR`, `es_ES`).
- **Offline Cryptographic Digital Signatures (`.pfx` / `.p12`, ICP-Brasil A1)**:
  - Sign PDFs offline with standard `adbe.pkcs7.detached` (SHA-256) PKCS#7/CMS signatures via `node-forge`, with optional reason, location, and visible seal stamp.
  - Offline signature verification (`Fill & Sign → Verify`) checking document integrity/tampering, signer CN, issuer, and certificate validity dates.
- **Interactive Form Builder & Auto-Field Detection**:
  - Create interactive AcroForm fields directly on any page (single-line text, multiline text, checkbox, dropdown combobox, and signature fields) or delete existing fields.
  - **Detect Fields** automatically turns underlined blanks (`____`), `[ ]` checkboxes, and colon-delimited labels into interactive form fields.
- **Smart Pattern Redaction (PII / LGPD)**:
  - Offline auto-detection with checksum validation for CPF, CNPJ, credit cards (Luhn), emails, phone numbers, ZIP/CEP, RG, and custom terms/regex, with optional overlay text (e.g., `LGPD`, `REDACTED`, or `{tipo}`) rendered on black redaction bars.
- **Space Audit & Advanced PDF Optimizer**:
  - Inspect exact byte breakdown by category (Images, Fonts, Content Streams, Attachments, Metadata) before optimizing.
  - Supports font subsetting, object deduplication, and selective stripping of embedded thumbnails, hidden metadata (Info/XMP), attachments, and JavaScript/auto actions.
- **Multi-Step Batch Action Wizard**:
  - Chain multiple operations in sequence across batches of PDFs (OCR, A4 standardization, PII redaction, metadata sanitization, flatten, watermark, page numbering, continuous Bates numbering, and compression) with built-in workflow presets.
- **Bates Numbering & PDF Page Labels (`/PageLabels`)**:
  - Apply sequential Bates codes (prefix, zero-padded digits, suffix, position, skip cover) across single or batch documents.
  - Configure custom `/PageLabels` schemes (e.g., lowercase Roman numerals `i, ii, iii` for front matter and Arabic `1, 2, 3` for the main body).
- **Comments Summary Export & Sidebar Filtering**:
  - Filter annotations by text or type in the Comments panel, see quoted text under highlights, and export a structured summary report to **PDF (A4)**, **Markdown (`.md`)**, or **CSV (`.csv`)**.
- **Embedded Attachments & PDF Layers (OCG)**:
  - New **Attachments** sidebar panel to list, attach, extract, and remove embedded files.
  - New **Layers** sidebar panel to toggle Optional Content Groups (OCG) live.
- **Clickable Links, Link Editor & Auto-Bookmarks**:
  - Click internal page links and external URLs directly in the viewer, draw/remove links with **Add Link**, and auto-generate a bookmark hierarchy from detected headings (**Bookmarks → Auto**).
- **Offline HTML & Markdown → PDF Converter**:
  - Convert local `.html` and `.md` files to PDF using Electron's embedded Chromium engine with all external network requests (`http`/`https`/`ws`) strictly blocked.
- **Vector SVG Printing**:
  - Prints pages as crisp vector SVG (with automatic landscape rotation and PNG fallback for massive raster scans).
- **Offline Read Aloud (TTS)**:
  - Reads document text aloud page-by-page using local Windows voices (Web Speech API) with speed control and pause/resume.
- **Undo Across Saves & Crash Auto-Recovery**:
  - `Ctrl+Z` / `Ctrl+Y` now survive `Save` via bounded in-memory snapshots.
  - Periodic 45-second offline auto-save drafts prompt to restore unsaved documents after an unexpected shutdown.

### Tests
- Expanded unit test suite from 55 to **74 tests** covering Tier 1, Tier 2, i18n (`pt`/`en`/`es`), and Neural PP-OCRv5 + Option B OCR (`test/tier1.test.ts`, `test/tier2.test.ts`, `test/i18n.test.ts`, `test/ocr-neural.test.ts`).

---

## [0.5.2] — 2026-11-25

### Added
- **Resizable text editing box (expand horizontally)**:
  - Added right-edge (`⬌`) and bottom-right resize handles to the text edit box to reflow text without wrapping over content below; double-clicking the right edge expands to available free space or page margin.
  - **Auto-expansion for single-line fields**: typing longer text in a single-line field automatically expands the width rightward until the next field or margin.
  - Persists expanded `maxWidth` in the PDF while keeping erasure strictly limited to the original text area.

---

## [0.5.1] — 2026-11-25

### Fixed
- **Text editing, selection, search, and export for Type 3 vector fonts without `/ToUnicode`** (common in PDF/A files generated by iText, Ghostscript, and government portals):
  - Offline automatic recovery of character mapping (`code → Unicode`) and bold detection via clean-sheet glyph OCR with voting and signature caching.
  - Automatic repair of inverted or degenerate `/FontBBox` entries (such as `[0 0 1 -1]`), aligning selection and editing boxes directly over visual text.
  - Stripped invisible `/.notdef` spacers that merged separate columns into overlapping blocks.
- **Text block grouping & selection**: cleanly separates side-by-side columns, large vertical gaps, and font-size/bold transitions; clicking *Edit Text* selects the smallest block under the cursor.

### Tests
- Added regression test in `test/text-editing.test.ts` covering Type 3 fonts with inverted `/FontBBox`, empty spacers, text recovery, search, and editing (55 tests total).

---

## [0.5.0] — 2026-11-24

### Added
- **Floating formatting toolbar** for text editing (size, bold, italic, alignment, color, and overflow warning) and **Add Text** tool anywhere on a page.
- **Find & Replace** across the entire document or current page (single `Ctrl+Z` undo).
- **Add Image** directly onto existing pages.
- **Crop margins** and **Standardize page sizes** (A4 / Letter).
- **Flatten PDF** (burn annotations, signatures, stamps, and form fields into page content) and **Sanitize metadata** (strip hidden Info and XMP data).
- Interactive **Bookmarks (Outline) editor**.
- **Export tables to CSV** (Excel-ready).
- **Compare PDFs** side-by-side with line-level text diff and visual diff map.
- **Measurement ruler** with configurable architectural/engineering scale and **Batch processing** (compress, watermark, page numbers, sanitize, flatten, and OCR).
- **Reading mode** (Normal, Sepia, and Night).

### Fixed
- Text editing with Type0 subset fonts (avoids `.notdef` boxes), Unicode fallback for characters outside WinAnsi (avoids `?`), NFD/PUA/ligature normalization, line-accurate redaction, and atomic file writes.

---

## [0.4.0] — 2026-11-20

### Added
- **Tabbed interface**: one document per tab, remembering page, zoom, and search (`Ctrl+Tab`, `Ctrl+W`).
- **Original-font text editing** reusing the PDF's embedded font, with Windows system font fallback.
- **Convert** PDF to Word (`.docx`), plain text (`.txt`), and images (PNG/JPEG).
- **OCR** in Portuguese, English, and Spanish (or combined).
- **Two-page spread view** and **Full Screen** (`F11`).
- **Remove Watermark** (Word, Acrobat, Foxit, and PapyrusPDF watermarks).
- **Protect**: password strength meter, strong password generator, recipient-watermarked copies, and rasterized image-only copies.
- Disabled Electron's online spellchecker dictionary download to guarantee 100% offline operation.

---

## [0.3.0] — 2026-11-15

### Added
- First public Windows release of **PapyrusPDF**: reading, printing, annotations, stamps, forms, visual signing, page organization, text editing, password protection, compression, and offline OCR.
