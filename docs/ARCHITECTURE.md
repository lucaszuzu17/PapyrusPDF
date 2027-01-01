# PapyrusPDF Architecture

> Leia em português: [ARCHITECTURE.pt-BR.md](ARCHITECTURE.pt-BR.md)

This guide explains how PapyrusPDF is put together, so you can find where a change belongs before you make it. It describes the code it comes with, which can be newer than the published version. What is known to be missing is under "Known gaps". A pull request that changes what this guide says updates it, in both languages.

See also: [CONTRIBUTING.md](../CONTRIBUTING.md) for set-up and rules, and [RELEASING.md](RELEASING.md) for releases.

## Overview

PapyrusPDF is one Electron desktop app (one npm package, one installer) with no servers and no network calls. It is a layered monolith with a strict call direction:

renderer > preload bridge > main process > engine worker > PDF engine

- The **engine** (`src/engine`) imports nothing from Electron, React or `src/main`.
- The **renderer** imports only engine *types* (from `engine/types.ts` and `engine/core.ts`) and one dependency-free helper (`engine/fontname.ts`).
- `src/shared` holds code more than one side uses: the translations (`i18n.ts`, with the dictionaries in `i18n/pt.ts`, `en.ts` and `es.ts`), the print-layout maths (`print-types.ts`), the allowed engine actions (`engine-actions.ts`), the actions that break signatures (`signature-policy.ts`), the CSV cell writer (`csv.ts`), the password generator (`random-password.ts`), the names of recovery drafts (`recovery-ids.ts`) and the saved names of earlier versions (`settings-migration.ts`). From the other folders it imports only engine *types* (`engine-actions.ts`).

| Folder | What lives there |
|---|---|
| `src/main/` | Electron main process: window, IPC handlers, files, recents, crash recovery, HTML/Markdown to PDF, printing; the engine worker; Windows font lookup |
| `src/preload/` | The bridge exposed to the renderer as `window.papyrus` |
| `src/renderer/` | React 19 user interface |
| `src/engine/` | UI-free PDF engine on top of MuPDF, ONNX Runtime, tesseract.js and node-forge |
| `src/shared/` | Translations (pt, en, es), allowed engine actions, print maths and the other rules the sides share |
| `models/ocr/` | Bundled PaddleOCR models (see [NOTICE](../NOTICE)) |
| `build/` | Icons, the icon generator and the check that keeps the test hook out of the published build |
| `test/` | `node:test` unit and integration tests, fixture generator, click-through (E2E) harness (`e2e.mjs` is the entry point; the scenarios are in `test/e2e/`) |

No source file is very large: about 500 lines is the limit, and `test/file-size.test.ts` fails above 550 in `src/` and `test/` (the three translation dictionaries are the only exception).

The code is in English: `test/english-names.test.ts` fails on a Portuguese word in a comment, a test title or a file name, and on the program's old name, "papiro", outside a short list of places where an earlier version must still be understood. The only Portuguese and Spanish texts are the dictionaries in `src/shared/i18n/` and test data.

## Process model

```mermaid
flowchart LR
  subgraph Renderer["Renderer (React 19, contextIsolation)"]
    UI["Renderer shell: Ribbon, Viewer, Sidebar, Dialogs"]
    ST["Renderer state: state.tsx"]
    API["Engine proxy: api.ts"]
  end
  PRE["Preload bridge: window.papyrus"]
  subgraph Main["Main process (Electron)"]
    MP["IPC, dialogs, files, print, recovery"]
  end
  subgraph Worker["Engine worker thread"]
    EW["One PdfEngine per tab"]
  end
  subgraph Engine["PDF engine library: src/engine"]
    CORE["PdfEngine facade: core.ts"]
    HELP["OCR, signatures, fonts, feature helpers"]
  end
  UI --> ST
  ST --> API
  API --> PRE
  PRE -->|"ipcRenderer.invoke"| MP
  MP -->|"postMessage id, doc, caller, lang, method, args"| EW
  EW -->|"result or event"| MP
  MP -->|"webContents.send"| PRE
  EW --> CORE
  CORE --> HELP
```

Text version of the diagram: the renderer's shell and feature code work through one React state store, which calls the engine proxy in `api.ts`. The proxy goes through the preload bridge (`window.papyrus`) with `ipcRenderer.invoke` into the main process. Main forwards engine calls to the engine worker thread with `postMessage({id, doc, caller, lang, method, args})`. The worker keeps one `PdfEngine` per open tab and answers with a result or an error; it can also post progress events, which main relays to the renderer with `webContents.send`. The `PdfEngine` facade delegates to the OCR pipeline, digital signatures, font services and document feature helpers.

The four runtime parts:

1. **Main process** (`src/main/`): `index.ts` keeps the start-up order (profile folder, single-instance lock and Explorer hand-off, engine thread, IPC handlers, window); the files it loads start nothing by themselves. The rest is by subject: what the parts share (`main-state.ts`), the frameless window and the quit guard for unsaved changes (`window.ts`), calls to the engine thread (`engine-thread.ts`), dialogs, file read and write and locale (`file-channels.ts`, with the argument checks in `ipc-args.ts` and their messages in `file-call-check.ts`), recents (`recents.ts`, `recents-store.ts`), crash recovery (`recovery-channels.ts`, `recovery-store.ts`), offline HTML/Markdown to PDF (`html-to-pdf.ts`, `markdown.ts`), printing (`print.ts`, `print-layout.ts`), and printers and default apps (`system-channels.ts`).
2. **Engine worker** (`src/main/engine-worker.ts`, `src/main/engine-worker-ops.ts`): a Node `worker_threads` worker that holds `Map<docId, PdfEngine>`, one engine per tab, coordinated by a 4-lane priority scheduler (`worker-scheduler.ts`: `urgent` > `interactive` > `normal` > `background` with per-doc write barriers and cooperative yields) and a byte-bounded 64 MiB LRU render cache (`render-cache.ts`). It offloads ONNX/Tesseract OCR to a lazy, bounded worker pool (`ocr-pool.ts`, `ocr-worker.ts`), handles Type 3 text recovery, writes exports and recovery drafts directly to disk, runs the batch pipeline (`batch-output.ts`), and uses the Windows font locator (`system-fonts.ts`).
3. **Preload bridge** (`src/preload/index.ts`): `contextBridge.exposeInMainWorld("papyrus", api)` with typed wrappers over `ipcRenderer.invoke`, `send` and `on`. Its type `PapyrusApi` is declared on `Window` in `src/renderer/src/env.d.ts`.
4. **Renderer** (`src/renderer`): a React 19 single-page UI with `React.lazy` code splitting for non-initial panels and modals (`App.tsx`). All state lives in one React context (`state.tsx`), put together from the hooks in `state/` (language, theme, preferences, tabs, dialogs, file actions, printing, non-blocking per-tab search and OCR, recovery); the hooks run in the order their effects need. `Viewer.tsx` and `sidebar/PagesPanel.tsx` virtualize large documents using a `Float64Array` prefix-sum layout index (`viewer/layout-index.ts`) and bounded render queue (`viewer/render-queue.ts`). Command flows are in `features/`, one file for each group; the ribbon is `Ribbon.tsx` with one command table for each tab in `ribbon/`; the side panel is `Sidebar.tsx` with one file for each panel in `sidebar/`. A page is `PageView.tsx`, with rendering, text selection, pointer tools, the inline editor, form fields and geometry in `page/`; the print dialog is `PrintDialog.tsx`, with its options and preview in `print/`. Icon drawings are in `icons/`. The styles are in `styles/`, loaded by `main.tsx` in the order of the cascade; each file ends between two rules that had no blank line between them, so the built stylesheet did not change when they were split.

Why workers: MuPDF (WASM) and OCR are CPU-heavy, so running them in main would freeze the window. The engine worker prioritizes active-tab renders over background jobs and offloads OCR inference to dedicated `ocr-worker.ts` threads via `ocr-pool.ts`, so reading, scrolling and switching tabs stay responsive during OCR. If the engine worker crashes, open documents are recovered from their crash-recovery drafts (the worker is not restarted; idea R11 in [CONTRIBUTING.md](../CONTRIBUTING.md)).

## The PDF engine

`src/engine` is a library with no UI. It can be tested directly in Node (`node --test`).

| Part | Files | Responsibility |
|---|---|---|
| PDF engine front door | `core.ts`, `context.ts`, `types.ts`, `engine-types.ts` | The `PdfEngine` facade (ADR-001): one short method for each action, which passes the call to its topic module. `context.ts` is the internal state the topics share; a call from one action to another goes through the engine again, so rewriting actions are tracked. `types.ts` holds every data type shared with the renderer. |
| Topics | `topics/*.ts` | What each action does: document and save, protection, optimisation, render and text, annotations and redaction, attachments, layers, links and outline, pages, page formats and labels, text editing and its fonts, decoration (header/footer, watermark, images), export and compare, print sheets, OCR text layer, forms and signatures. |
| Shared helpers | `content.ts`, `encoding.ts`, `geometry.ts`, `save-options.ts` | Writing page content, text encodings, geometry, save options and the incremental-save probe. |
| OCR pipeline | `ocr-node.ts`, `ocr-paddle.ts`, `ocr-prep.ts` | Picks PaddleOCR (neural, ONNX) when `models/ocr` is found, else Tesseract; detection, recognition and orientation; image clean-up and deskew. |
| Digital signatures | `sign.ts`, `sign-verify.ts`, `sign-shared.ts` | PKCS#12 parsing, PKCS#7 detached SHA-256 signing with ByteRange patching, offline verification. |
| Text and font services | `fonts.ts`, `fontname.ts`, `type3.ts`, `type3-recovery.ts` | Font-name parsing, ToUnicode reuse of embedded fonts, Type 3 font repair and recovery. |
| Document feature helpers | `redact-patterns.ts`, `heading-outline.ts`, `comment-summary.ts`, `forms.ts`, `watermarks.ts`, `compare.ts`, `tables.ts`, `docx.ts` | PII redaction patterns, automatic outline, comment summaries, form fields, watermark detection, document compare, CSV and Word export. |

How an edit works: every action that changes the content of the open document runs inside `op(name, fn)`, which wraps MuPDF's journal (`beginOperation` / `endOperation`, or `abandonOperation` on error), so each edit is one undo step. It returns a fresh `DocInfo` (page sizes, labels, outline, `canUndo`, `canRedo`, `dirty`, `signed`, `saveMode`), alone or with the action's own result; the renderer bumps its revision and re-renders the visible pages. Undo also works across a save: the engine keeps snapshots of the bytes before each save, for documents up to 15 MB (`topics/save.ts`). Showing or hiding a layer is not an edit: it has no undo step.

Text editing uses a font fallback chain: the original embedded font, then the matching Windows font, then a Base-14 font, then Unicode fallback fonts. It reports which font it used.

Language (ADR-009): the engine's messages, and the text it writes into documents (copy label, signature seal, comment summaries, CSV page separator, redaction type names, default names, dates), come from the `engine.*` keys of the dictionaries in `src/shared/i18n/` (pt, en and es). Main sends the chosen language with every message; the worker sets it on the tab's engine before the call (an unknown value counts as Portuguese), so a change of language applies to the next action on open documents. Text already written into a document does not change. A `PdfEngine` made without a language is Portuguese. Errors that come from MuPDF itself, and errors only a developer can cause, stay in English.

## IPC contract

PapyrusPDF has no HTTP API. Its contracts are in-process:

**Renderer to main** (`ipcMain.handle`, through `window.papyrus`). Errors thrown in main reach the renderer as `Error invoking remote method '<channel>': Error: <message>`.

| Group | Channels |
|---|---|
| Engine | `engine` (tab id, method name, arguments, optional priority/cancel metadata), `engine-cancel-key` |
| Files and dialogs | `open-dialog`, `save-dialog`, `folder-dialog`, `allow-dropped-path`, `read-file`, `write-file` (atomic: synced temp file, then rename with lock retries), `check-writable`, `join-path`, `show-in-folder`, `open-external` (only `http(s)://` and `mailto:`) |
| Conversion and print | `convert-to-pdf`, `print`, `get-printers` |
| Crash recovery | `recovery-list`, `recovery-write-draft` (worker-direct, zero PDF bytes over IPC), `recovery-adopt` (atomic restore handoff), `recovery-save`, `recovery-load`, `recovery-delete`, `recovery-clear` (only the drafts it is given) |
| Recents | `recent-list`, `recent-add`, `recent-page` (send), `recent-remove`, `recent-clear` |
| Window and app | `state` (send), `set-fullscreen`, `win-minimize`, `win-maximize`, `win-close`, `win-is-maximized`, `take-pending-path`, `get-locale`, `set-lang`, `open-default-apps`, `is-e2e` |

**Main to renderer** (`webContents.send`): `open-path`, `win-maximized`, `fullscreen`, `progress`, `ocr-progress`.

**Main to worker** messages:

| Direction | Shape | Meaning |
|---|---|---|
| main to worker | `{id, doc, caller, lang, method, args}` | call `method` on the tab's engine; `caller` is `renderer` or `main`; `lang` is the app's language; `dispose` closes that tab's engine |
| worker to main | `{id, result}`, `{id, error}` or `{id, refused}` | reply; a result carrying `rgba` pixels transfers its buffer; `refused` is the code of a call that is not allowed |
| worker to main | `{event, data}` | progress event, relayed to the renderer |

**Engine calls**: the `engine` channel reaches only the `PdfEngine` methods and worker actions listed in `src/shared/engine-actions.ts`; `src/renderer/src/api.ts` is typed from that list, and asks the person before a call that would break signatures (see "Main flows"). Coordinates are in MuPDF page space (points, origin top-left, y down).

## Main flows

- **Open a PDF:** the renderer gets the bytes through `open-dialog` or `read-file` (or drag and drop, the command line, a second instance, a recovery draft), then calls `engine(tab, "open", bytes, name)`. The worker creates the tab's `PdfEngine` and returns `DocInfo`; an encrypted file asks for a password and calls `unlock`. The renderer registers the file in recents and renders the visible pages.
- **Edit text, then save:** with the edit-text tool, `PageView` loads the page text (`pageText`), then `editText` runs as one undoable operation that removes the old glyphs, covers scanned backgrounds, picks fonts and appends new content. On Ctrl+S the renderer checks the path (`check-writable`), the engine serialises the document (`save()`), and main writes the bytes atomically. The recovery draft is then deleted. A document with no digital signature is rewritten whole (`garbage,compress,objstms`), reopened, and keeps an undo snapshot.
- **Save a signed PDF (ADR-006):** the engine appends the changes after the bytes the document was read from (an incremental save) and checks that the output starts with those bytes, so the signatures stay valid. MuPDF leaves a change out of the next incremental save once the document's bytes were written for anything else (a draft, an export), so the open document of a signed file is never written: a copy of its bytes gets the changed objects (`append-changes.ts`), is written, read back and compared with the document. If they differ, nothing is saved and the next save rewrites the file, after the warning. `saveMode` in `DocInfo` says how the next save will write: `normal` (not signed), `incremental` or `rewrite`. It is `rewrite` after an action that cannot be appended, when MuPDF had to repair the file on opening, and when an append failed; saving then breaks the signatures, so the renderer warns first (Continue / Cancel).
- **Actions that break signatures:** `REWRITING_ACTIONS` in `src/shared/signature-policy.ts` is the one list of them (deleting, reordering, rotating, cropping or standardising pages, editing or replacing text, redaction, flattening, removing watermarks, cleaning metadata, compressing, optimising, protecting and unprotecting). On a signed document, the proxy in `api.ts` asks before any of them runs (`rewrite-guard.ts`); Cancel changes nothing. Compressing and optimising rewrite only the copy they return. A new action that rewrites the file must be added to the list.
- **Crash recovery (ADR-007):** every 45 seconds, unless the app is busy, every dirty tab whose `(gen, rev)` changed gets a draft, background tabs included and the front one first (`autosave.ts`, `state/use-recovery.ts`), with an overlap guard against slow writes. Main orchestrates a `main`-only worker action (`writeRecoveryDraft` -> `writeRecoveryDraftToFile` in `topics/save.ts`) that checks signed incremental files over 25 MB in O(1) without allocating, checks exact serialized buffer size before copying or writing, and writes directly to a synced unique temp file before atomic commit (`recovery-store.ts`, `recovery-channels.ts`) — zero PDF bytes cross renderer IPC. Tabs over 25 MB or with failed disk writes show a throttled user notice while preserving any prior usable draft. Draft ids carry a session key, `d_<session>_<tab>` (`recovery-ids.ts`), and clean exit removes only this session's drafts. At restart, Restore opens each draft as unsaved and atomically transfers ownership on disk via `adoptDraft` (zero duplicate/missing crash window); drafts that cannot be opened stay offered (`restore-drafts.ts`).
- **Batch:** `batchProcess` in the worker opens each file with an engine of its own, runs the chosen steps and writes the result exclusively via `writeBatchOutputExclusive` (`batch-output.ts`), retrying `EEXIST` collisions cleanly so external files are never overwritten (`name (processed).pdf`, `name (processed 2).pdf`, in the app's language). When batch edits invalidate digital signatures, the affected filenames are reported in `BatchResult.signedBroken`.
- **OCR:** `ocrPages` prepares pages on the engine worker and offloads orientation detection and recognition to a lazy, bounded `ocr-worker.ts` pool (`ocr-pool.ts`, `ocr-paddle.ts`, `ocr-paddle-ops.ts`, `ocr-node.ts`) with idle auto-unload. OCR runs per-tab without blocking other tabs, supports mid-job cancellation (`cancelOcr`), marks signed documents for rewrite (`signature-policy.ts`), and writes an invisible text layer in one undoable operation per page.
- **Print:** the print dialog sends `PrintJobOptions` to main. Main resolves the page list, asks the worker to write one SVG or PNG file per page into a temporary folder, builds an HTML layout (scale, poster, N-up or booklet), loads it into a hidden window, calls `webContents.print`, then removes the window and the folder. The layout (`src/main/print-layout.ts`) has one paper for the whole job, because the print call takes one size and one orientation. When the pages ask for different papers in the scale or poster mode, that paper holds the largest of them and stands upright (unless every page is landscape); each sheet keeps its own layout, and a sheet of the other orientation is turned 90 degrees clockwise onto it.
- **Sign with an A1 certificate:** the user picks a `.pfx`; `inspectPfx` reads the signer certificate (and the renderer warns if it is not within its dates). `signDigital` serialises the document; `sign.ts` adds the signature dictionary and widget, saves, patches the ByteRange and fills in a detached SHA-256 PKCS#7 signature. Main writes the file and the tab reopens the signed bytes. A document that is already signed gets the new signature appended, so the earlier ones stay valid; when it can no longer be appended to, the person is warned before signing.
- **Verify signatures:** the renderer reads the tab's file from disk and the engine checks those bytes (`sign-verify.ts`), never a copy it has just written. A tab with no file yet is checked with the bytes it was opened from. A signature counts only when its ByteRange leaves out nothing but its own Contents.

## Data on the user's computer

- **Settings** in the renderer's `localStorage`, keys `papyrus.*` (language, theme, layout, read mode, OCR options, the saved handwritten signature, stamp name).
- **Recent files** in `%APPDATA%/PapyrusPDF/recent-files.json` (12 entries with the last page).
- **Crash-recovery drafts** in `%APPDATA%/PapyrusPDF/recovery/` (one PDF for each draft plus `index.json`). A normal exit deletes only the drafts of that session.
- **OCR cache** in `%APPDATA%/PapyrusPDF/ocr-cache/` (copies of the Tesseract language data).
- Temporary folders `%TEMP%/papyrus-print-*` and `%TEMP%/papyrus-html2pdf-*`.

Names of version 1.0.2 and earlier (ADR-003): the settings were `papiro.*` and the recent files `recentes.json`. `src/shared/settings-migration.ts` has the one table of old and new names:

- At start-up, before anything reads a setting, each setting that has an old name and no new one is copied, once (the setting `papyrus.migrated` lists what was copied). The old value stays, so going back to 1.0.2 finds it. While the copy cannot be made (the storage cannot be written), reads fall back to the old name.
- The main process reads `recent-files.json`, and `recentes.json` only while the new file does not exist (`src/main/recents-store.ts`). A damaged `recentes.json` counts as an empty list and is not overwritten.
- What the person deletes stays deleted: deleting the saved signature also deletes its old copy, and clearing the recent files or removing one does the same in `recentes.json`.

Other old names that still work: the profile folder `Papiro PDF` (copied at the first start), the variable `PAPIRO_OCR_MODELS` (read after `PAPYRUS_OCR_MODELS`), print leftovers named `papiro-print-*` (cleaned), watermarks named `PapiroGS` in documents (recognised by watermark removal), and the placeholders `{data}`, `{arquivo}` and `{tipo}` (beside `{date}`, `{file}` and `{type}`). The Windows identity `local.papiro.pdf` and the package name `papiro-pdf` do not change.

These names are saved on users' computers. Renaming any of them must keep the old name working (project rule in [CONTRIBUTING.md](../CONTRIBUTING.md)).

## Build and packaging

- **Bundling:** `electron-vite` builds three targets (main, preload, renderer) into `out/`; the worker is imported with `?nodeWorker`. The run-time libraries (`mupdf`, `onnxruntime-node`, `tesseract.js` and `node-forge`) are kept out of the bundle and loaded from `node_modules` at run time.
- **Test build:** `npm run build:e2e` builds the same source with `--mode e2e` into `out-test/`, and `npm run dist:e2e` packages it, unpacked, into `dist-test/`. Only this build contains the click-through test hook (`src/main/test-hook.ts`), behind the build-time constant `__E2E_BUILD__`; the hook runs the script named by `PAPYRUS_E2E` (packaged: only with `PAPYRUS_E2E_PACKAGED=1`; the old `PAPIRO_E2E` variables no longer start it). `npm run dist` runs `build/check-no-test-hook.ts` on `out/` before packaging and stops if it finds the hook, under its new or its old name.
- **Type check:** `tsc --noEmit` with `strict` on; the tests run the `.ts` files directly through Node 24.
- **Installer:** `electron-builder` makes an NSIS x64 installer, `dist/PapyrusPDF-Setup-<version>.exe`: per-user, install folder can be changed, desktop and Start-menu shortcuts, installer languages pt_BR, en_US and es_ES, `.pdf` file association (role Editor), app data kept on uninstall. `asar` is off, and the package includes `out/`, `models/ocr/` and the runtime `node_modules`.
- **Not configured:** code signing, a publisher, automatic updates (see "Ideas for later" in [CONTRIBUTING.md](../CONTRIBUTING.md)).

## Security posture

Offline by design: the spellchecker is off, models are bundled, and there is no update channel. The HTML/Markdown to PDF window uses an in-memory session that cancels `http`, `https`, `ws` and `wss` requests and runs with `javascript: false` and `sandbox: true`. The renderer's Content Security Policy is `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'`. Signature verification is integrity-only: it checks the signed bytes and the signature made with the embedded certificate. It shows the certificate's dates but does not judge them, does not check who issued it, and makes no online revocation check.

What protects the app:

- **Engine calls:** `src/shared/engine-actions.ts` is the one list of allowed actions (ADR-002), with argument checks including pre-allocation upper bounds on scale/DPI and pixmap budgets (`src/engine/render-limits.ts`). The worker checks every call with `checkEngineCall`; the main process checks sender origin (`isFromMainWindow`), path authorization (`src/main/path-auth.ts`), and `checkEngineCall` on what the renderer asks, refusing `main`-only actions such as `printFiles` and `writeRecoveryDraft`. Refused calls get a message in the user's language, never containing arguments or document content. Permanent redaction (`src/engine/topics/annotations.ts`) removes overlapping annotations, popups, links and `/AcroForm` widgets before `applyRedactions`.
- **File calls & offline isolation:** `src/main/ipc-args.ts` validates paths (full drive/UNC paths, no NUL, no Windows devices or reserved device names), bytes, joined folders and external URLs, paired with `PathAuthorizer` (`src/main/path-auth.ts`) and `isFromMainWindow` (`src/main/window.ts`) across file, recents, recovery, convert and engine channels. Hidden HTML/Markdown conversion and print windows run with `javascript: false`, strict URL allowlists (`src/main/window-policy.ts`), CSP, navigation/webview/permission denies, and a concurrency cap. `npm run build` and `npm run dist` both run `build/check-no-test-hook.ts`.
- **No outside code in the published app:** the click-through test hook exists only in the test build (see "Build and packaging", ADR-004). The published build ignores `PAPYRUS_E2E`.
- **Sandboxed windows:** every window runs with `sandbox: true`, `contextIsolation: true` and `nodeIntegration: false` (ADR-005). A sandboxed window loads only a single CommonJS preload, so `electron.vite.config.ts` builds `out/preload/index.cjs`, and the preload may load nothing but `electron` at run time. `test/window-security.test.ts` checks the settings, and the click-through tests check that the running window is sandboxed.
- **Passwords:** generated passwords come from `crypto.getRandomValues`: the owner password made when none is given (`src/shared/random-password.ts`) and the one the protect dialog suggests (`src/renderer/src/password.ts`).
- **CSV exports:** `src/shared/csv.ts` writes every cell. A cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return (spaces aside) gets a leading `'`, so a spreadsheet reads it as text. A plain signed number such as `-12,50` or `+3` stays a number, so sums still work.

## Known gaps

What is known not to work as it should, or not to be tried yet, in the code as it is. The larger ideas (R11 to R16) are under "Ideas for later" in [CONTRIBUTING.md](../CONTRIBUTING.md). A pull request that closes a gap removes its row, in both languages.

### In the app

| Area | Today | Where |
|---|---|---|
| Signed PDFs and undo | Undo across a save of a signed PDF goes back to an older snapshot, and the next save appends to that one instead of what is on disk | `src/engine/topics/save.ts` |
| Signed PDFs and undo | After a rewriting action is undone, the next save still rewrites the file (after the warning) | `src/engine/core.ts` |
| Signed PDFs | A file that was rewritten keeps its broken signatures and still counts as signed, so the warnings go on | `src/engine/sign-verify.ts` |
| Engine calls | Objects are checked only in their named fields, and `setOutline` takes any list of objects | `src/shared/engine-actions.ts` |
| CSV export | The app's own page line becomes `'--- Page 1 ---`, and a lone `-` becomes `'-` | `src/shared/csv.ts` |
| Header and footer | `$$` or `$&` in the name of the document is read as a pattern instead of text | `src/engine/topics/decorate.ts` |
| Header and footer | The hint of the dialog shows `{data}` and `{arquivo}` in the three languages, not `{date}` and `{file}` | `src/shared/i18n/` |
| Language | Still in one language: the label of the Quick Access bar for screen readers, the paper names of the print dialog, the suggested file name `_comentarios.pdf` and the proofing language of Word files | `TitleBar.tsx`, `print-types.ts`, `PrintDialog.tsx`, `docx.ts` |

### In the tests and the build

| Area | Today | Where |
|---|---|---|
| Coverage run | Sometimes hangs in the OCR tests while the computer is busy; cause unknown | `test/ocr-neural.test.ts` |
| Click-through tests | Run in Portuguese only, and take the person's mouse when it moves over the window | `test/e2e/` |
| Click-through tests | Once in a while the paragraph editor does not open; cause unknown | `test/e2e/main-case.mjs` |
| Click-through tests | Batch, crash recovery, certificate signatures and Markdown to PDF are not clicked through | `test/e2e/` |
| Signed save | The case of one append that fails is tested only with a simulated failure, not with a real one of MuPDF | `test/engine-language.test.ts` |
| Printing | No real printer was used with a document of mixed page orientations | `src/main/print-layout.ts` |
| Upgrade from 1.0.2 | Tried with one real profile (theme and recent files came through); the saved signature and the other settings were checked only with the names and values 1.0.2 writes | `test/settings-migration.test.ts` |
| Test hook check | Runs through `npm run build` and `npm run dist`; a direct `electron-builder` run without `npm run build` skips it | `build/check-no-test-hook.ts` |
