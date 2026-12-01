# Architecture — PapyrusPDF

## Architecture Analysis

### System Overview

PapyrusPDF is a single-package Electron desktop application with four runtime layers inside one OS process tree:

1. **Main process** (`src/main/index.ts`): owns the window, native dialogs, file I/O, recents, crash recovery, HTML/Markdown→PDF conversion and printing. It relays engine calls to a worker thread.
2. **Engine worker thread** (`src/main/engine-worker.ts`): a Node `worker_threads` worker that holds one `PdfEngine` per open tab (`Map<docId, PdfEngine>`), plus the OCR recognisers and the batch pipeline.
3. **Preload bridge** (`src/preload/index.ts`): `contextBridge.exposeInMainWorld("papiro", api)` with typed wrappers over `ipcRenderer.invoke/send/on`.
4. **Renderer** (`src/renderer`): a React 19 single-page UI (Ribbon, tabs, viewer, organizer, dialogs). Global state lives in one React context (`state.tsx`).

The **PDF engine** (`src/engine`) is a UI-free library on top of MuPDF (WASM), ONNX Runtime, tesseract.js and node-forge. It is testable directly in Node (`node --test`). `src/shared` holds code that both sides import: i18n dictionaries and print-layout maths.

### Architectural Style

A **layered monolith** (Electron multi-process, one deployable). The evidence:

- One npm package and one bundle per Electron target (main, preload, renderer) from electron-vite. There are no services and no network.
- There is a strict direction: renderer → preload → main → worker → engine. The engine imports nothing from Electron, React or main. The renderer imports only engine *types* and pure helpers (`engine/types.ts`, `engine/fontname.ts`).
- The engine is a large **facade class** (`PdfEngine`, core.ts) delegating to feature modules (`sign`, `forms`, `tier1`, `watermarks`, `type3`, `docx`, `tables`, `compare`, OCR modules).

### Component Relationships

```mermaid
flowchart LR
  subgraph Renderer["Renderer (React 19, contextIsolation)"]
    UI["Renderer Shell<br/>Ribbon, Viewer, Sidebar, Dialogs"]
    PV["Page Interaction<br/>PageView.tsx"]
    ST["Renderer State<br/>state.tsx"]
    FT["Renderer Feature Commands<br/>features.ts"]
    API["Renderer Utilities<br/>api.ts engine proxy"]
  end
  PRE["Preload Bridge<br/>window.papiro"]
  subgraph Main["Main process (Electron)"]
    MP["Main Process<br/>IPC, dialogs, files, print, recovery"]
    MD["Markdown Converter"]
  end
  subgraph Worker["Engine worker thread"]
    EW["Engine Worker<br/>one PdfEngine per tab"]
    SF["System Font Locator"]
  end
  subgraph Engine["PDF engine library (src/engine)"]
    CORE["PDF Engine Core<br/>PdfEngine facade"]
    OCR["OCR Pipeline"]
    SIG["Digital Signatures"]
    TXT["Text and Font Services"]
    HLP["Document Feature Helpers"]
  end
  SH["Shared i18n and Shared Print Math"]
  UI --> ST
  PV --> ST
  FT --> ST
  ST --> API
  PV --> API
  FT --> API
  API --> PRE
  PRE -->|"ipcRenderer.invoke"| MP
  MP -->|"postMessage id doc method args"| EW
  EW -->|"result or event"| MP
  MP -->|"webContents.send"| PRE
  MP --> MD
  EW --> CORE
  EW --> OCR
  EW --> SF
  CORE --> TXT
  CORE --> SIG
  CORE --> HLP
  CORE --> OCR
  UI --> SH
  MP --> SH
```

<!-- Text fallback: Renderer components (Shell, PageView, State, Feature Commands) call the api.ts engine proxy, which goes through the Preload Bridge (window.papiro) using ipcRenderer.invoke into the Main Process. The Main Process forwards engine calls to the Engine Worker thread with postMessage {id, doc, method, args}; the worker answers with results or progress events, which Main relays back to the renderer via webContents.send. The worker owns one PdfEngine (PDF Engine Core) per tab, which delegates to Text and Font Services, Digital Signatures, Document Feature Helpers and the OCR Pipeline; the worker also uses the System Font Locator. Renderer and Main both import Shared i18n and Shared Print Math. -->

### Data Flow

- **Document bytes** enter from a native dialog, the command line, Explorer second-instance, drag and drop (`File.arrayBuffer()`), or a recovery draft. They cross IPC as `Uint8Array` (structured clone) to the worker, where `PdfEngine.open` parses them into a MuPDF `PDFDocument` with journaling enabled (undo/redo).
- **Rendering**: the renderer asks `render(page, scale)`. The worker returns `{width, height, rgba}`, transferring the RGBA buffer, and the renderer paints it into a `<canvas>` with `putImageData`. Only pages near the viewport render (IntersectionObserver with an 800 px margin); thumbnails render lazily.
- **Mutations**: every edit is a `PdfEngine` method wrapped in `op(name, fn)` (`beginOperation` / `endOperation`, or `abandonOperation` on error). It returns a fresh `DocInfo` (page sizes, labels, outline, canUndo/canRedo, dirty). The renderer bumps `rev`, and visible pages re-render.
- **Saving**: `save()` serialises with `garbage,compress,objstms`, reopens the document from the bytes (keeping the cross-save undo stack), and returns the bytes. Main writes them atomically (temporary file in the same folder, then rename).
- **Settings and persistence**: renderer `localStorage` (`papiro.*` keys: language, theme, layout, read mode, OCR options, handwritten signature data URL, stamp name). Main `userData/recentes.json` (12 recents with last page). `userData/recovery/` (drafts + index.json, deleted on clean exit). `userData/ocr-cache/` (Tesseract traineddata copies).

### Key Design Decisions

Observed decisions, written as ADRs. The alternatives are the plausible options the code does not take (inferred, not documented by the author).

**ADR-1: Engine in a worker thread, one engine per tab**
- Context: MuPDF WASM and OCR are CPU-heavy and synchronous. Running them in main would freeze the window.
- Decision: one `worker_threads` worker. `Map<docId, PdfEngine>`. The renderer addresses documents by tab id.
- Consequences: the UI stays responsive, and closing a tab frees its memory (`dispose`). But all tabs share one thread, so a long OCR in one tab blocks engine calls from every tab. If the worker crashes, every open document is lost (the engine is marked dead and is not restarted).
- Alternatives rejected: (a) engine in the main process (would block the UI); (b) a utility process per tab (`utilityProcess`), which gives better isolation and crash containment but costs more memory and more IPC.
- Security: the worker runs with full Node privileges and receives method names from the renderer (see api-documentation.md, "Trust boundaries").

**ADR-2: Generic method-name RPC instead of a typed allowlist**
- Context: about 100 engine operations need to be reachable from the UI.
- Decision: the `engine` IPC channel forwards `(doc, method, args)`. The worker calls `special[method] ?? engine[method]`, rejecting only names that start with `_` and `constructor`.
- Consequences: adding a feature needs no IPC boilerplate. But the attack surface is every public **and TypeScript-private** method (for example `appendContent`, `serialize`), and argument types are not validated at runtime.
- Alternatives rejected: (a) an explicit allowlist built from `api.ts`; (b) schema-validated contracts (zod or hand-written guards).

**ADR-3: Offline-only processing**
- Context: a privacy promise ("100% offline").
- Decision: spellchecker off. The HTML→PDF window uses an in-memory partition that cancels http/https/ws and runs with `javascript: false` and `sandbox: true`. Models are bundled. There is no update channel.
- Consequences: strong privacy, but there are no automatic updates or certificate revocation checks (signature verification is integrity-only).
- Alternatives rejected: online OCSP/CRL; auto-updater (electron-updater).

**ADR-4: Full-rewrite saves with a snapshot undo stack**
- Context: users expect Ctrl+Z to work after saving.
- Decision: `save()` rewrites the whole file (`garbage,compress,objstms`) and keeps up to 6 pre-save snapshots (40 MB cap; documents over 15 MB get no snapshot).
- Consequences: files stay compact and undo survives saves. But **incremental saves are never used**, so saving a signed PDF invalidates its existing signatures (see code-quality-assessment.md, risk R2).
- Alternatives rejected: incremental save (`incremental` option) for signed or unmodified-structure documents; a journal-only undo.

**ADR-5: Font fallback chain for text editing**
- Context: edited text must look like the original even when the embedded subset font lacks glyphs.
- Decision: try the original embedded font, then the matching Windows font (embedded as Type0 Identity-H), then a Base-14 WinAnsi font, then Unicode fallbacks (Segoe UI Symbol, Cambria Math, and others). Report which font was used.
- Consequences: high fidelity on Windows, degraded on other operating systems (`findSystemFont` returns null outside win32).
- Alternatives rejected: always use Base-14 (low fidelity); bundle a Unicode font (bigger installer).

### Improvement Opportunities

- Split `PdfEngine` (core.ts, 2,856 lines) into feature services behind the same facade (document lifecycle, render/text, annotations/forms, page organisation, export/print, protection), and split `i18n.ts` per language. See code-structure.md.
- Replace the generic RPC with an allowlisted, validated contract shared by `api.ts` and the worker. Enable `sandbox: true` for the main window, and scope file IPC to dialog-returned paths.
- Restart a crashed worker, or move each tab to its own utility process.
- Use an incremental save when the document contains signatures.
- Make `info()` cheap (cache page boxes and invalidate them per operation) so large documents do not re-scan every page after each edit.
- Gate the E2E hook out of production builds at compile time.

## Interaction Diagrams

### Open a PDF (dialog, command line or Explorer)

```mermaid
sequenceDiagram
  participant U as User
  participant R as Renderer state.tsx
  participant P as Preload window.papiro
  participant M as Main index.ts
  participant W as Engine worker
  participant E as PdfEngine tab N
  U->>R: Open (Ctrl+O, ribbon, recent, drop)
  R->>P: openDialog() or readFile(path)
  P->>M: invoke open-dialog or read-file
  M-->>R: FileData path name bytes
  R->>P: engine(N, "open", bytes, name)
  P->>M: invoke engine
  M->>W: postMessage id doc=N method=open
  W->>E: new PdfEngine on first use, open(bytes)
  E-->>W: DocInfo, or encrypted pending
  W-->>M: result
  M-->>R: DocInfo
  alt needs password
    R->>U: password dialog
    R->>M: engine(N, "unlock", pw)
  end
  R->>M: invoke recent-add(path)
  M-->>R: last page
  R->>M: engine(N, "scannedPages")
  R->>R: show tab, render visible pages via engine render
```

<!-- Text fallback: the user triggers Open; the renderer gets file bytes through the preload bridge (open-dialog or read-file handled by main), then calls engine(N, "open") which main forwards to the worker; the worker creates or reuses the PdfEngine for tab N and returns DocInfo. If the PDF is encrypted the renderer asks for a password and calls unlock. The renderer then registers the file in recents (getting the last page), asks for scanned pages, shows the tab and renders visible pages. -->

### Edit text in place, then save

```mermaid
sequenceDiagram
  participant U as User
  participant PV as PageView
  participant R as Renderer state
  participant M as Main
  participant W as Worker
  participant E as PdfEngine
  U->>PV: click a text block with edittext tool
  PV->>W: engine pageText(page) via preload and main
  W->>E: pageText (Type 3 recovery first if needed)
  E-->>PV: TextBlock list
  U->>PV: type new text, commit
  PV->>W: engine editText(request)
  W->>E: one undoable op that redacts glyphs, covers scans, picks fonts, appends content
  E-->>PV: EditTextResult info and fonts used
  PV->>R: apply info, rev+1, re-render
  U->>R: Ctrl+S
  R->>M: invoke check-writable(path)
  R->>W: engine save()
  W->>E: serialize garbage compress objstms, reopen, push undo snapshot
  E-->>R: bytes
  R->>M: invoke write-file(path, bytes)
  M->>M: write tmp file then rename
  M-->>R: true
  R->>M: recent-add, recent-page, recovery-delete
```

<!-- Text fallback: with the edit-text tool the page view loads page text from the engine (recovering Type 3 text first if needed); after the user commits, editText runs inside one undoable operation that redacts the old glyphs, covers scanned backgrounds, selects fonts and appends new content; the renderer applies the new DocInfo and re-renders. On Ctrl+S the renderer checks the path is writable, asks the engine to save (full rewrite + reopen + undo snapshot), then main writes the bytes atomically via a temp file and rename, and the renderer updates recents and deletes the recovery draft. -->

### OCR scanned pages

```mermaid
sequenceDiagram
  participant R as Renderer
  participant M as Main
  participant W as Worker
  participant O as OCR Pipeline
  participant E as PdfEngine
  R->>M: engine ocrPages(pages, langs, dpi, quality, cleanup)
  M->>W: postMessage
  W->>O: recognizer(langs, quality) reuse or create Paddle or Tesseract
  loop each page
    W-->>R: event ocr-progress (via main webContents.send)
    W->>E: ocrPage(page, recognizer)
    E->>E: render pixmap at dpi
    E->>O: detectOrientation, preprocess, recognizeRgb
    O-->>E: words with boxes
    E->>E: op OCR rotates if needed and appends invisible text 3 Tr
  end
  W-->>R: words deskewed enhanced oriented info
```

<!-- Text fallback: the renderer calls ocrPages; the worker gets or creates a recogniser (PaddleOCR neural by default, Tesseract otherwise) and for each page posts an ocr-progress event to the renderer through main, renders the page, runs orientation detection, image clean-up and recognition, then writes an invisible text layer (and a page rotation if needed) inside an undoable operation, finally returning totals and DocInfo. -->

### Print with the Foxit-style dialog

```mermaid
sequenceDiagram
  participant R as PrintDialog
  participant M as Main
  participant W as Worker
  participant H as Hidden print window
  R->>M: invoke print(doc, PrintJobOptions)
  M->>W: engine info()
  M->>M: resolvePrintPages(opts)
  M->>W: engine printFiles(tmpDir, dpi, pages, opts)
  W-->>M: sheet list (SVG or PNG files written to tmpDir)
  M->>M: buildPrintHtml (scale, poster, N-up, booklet)
  M->>H: loadFile(tmpDir/index.html)
  M->>H: webContents.print(deviceName, copies, duplex, pageSize)
  H-->>M: ok or reason
  M->>M: destroy window, delete tmpDir
  M-->>R: ok, reason, pages
```

<!-- Text fallback: the print dialog sends PrintJobOptions to main; main reads page info from the worker, resolves the page list, asks the worker to write per-page SVG (or PNG) files into a temp folder, builds an HTML layout for the chosen handling mode, loads it into a hidden sandboxed window and calls webContents.print with the printer settings, then destroys the window, removes the temp folder and returns the result. -->

### Sign with an A1 certificate

```mermaid
sequenceDiagram
  participant R as features.ts signWithA1
  participant M as Main
  participant E as PdfEngine via worker
  participant S as Digital Signatures sign.ts
  R->>M: openDialog pfx
  R->>E: inspectPfx(bytes, pw)
  E->>S: parse PKCS12, pick signer cert
  S-->>R: PfxCertInfo (warn if expired)
  R->>M: saveDialog
  R->>E: signDigital(options)
  E->>E: peekBytes (full serialisation)
  E->>S: signPdfBytes adds Sig dict and widget, saves, patches ByteRange, signs PKCS7 SHA-256
  S-->>R: signed bytes
  R->>M: write-file(path)
  R->>E: reopen(bytes) via adoptFile
```

<!-- Text fallback: the user picks a .pfx; the engine inspects it (signer certificate, validity) and the UI warns if expired; after choosing a target path the engine serialises the current document, sign.ts adds a signature dictionary and widget, saves without object streams, patches the ByteRange, builds a detached SHA-256 PKCS#7 signature and fills the Contents placeholder; main writes the file and the tab adopts the signed bytes. -->
