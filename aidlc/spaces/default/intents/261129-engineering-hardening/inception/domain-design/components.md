# Component Catalogue — PapyrusPDF Engineering Review

Built from `inception/requirements-analysis/requirements.md` (FR1–FR8, NFR1–NFR9), the code knowledge base (`aidlc/spaces/default/codekb/PapyrusPDF/architecture.md`, `component-inventory.md`), the team practices (`inception/practices-discovery/team-practices.md`) and the answers in `domain-design-questions.md` (DQ1–DQ7). The 18 existing building blocks keep their names from component-inventory.md (written here in PascalCase); 6 are new: EngineActionContract, SettingsMigration, RecoveryStore, CiWorkflows, ContributorDocumentation, plus the lint/format and test-build duties added to BuildTooling. Decisions are recorded in `decisions.md` (ADR-001 to ADR-009).

```yaml
components:
  - name: MainProcess
    summary: Electron main process - window, IPC handlers, file access, recents, print pipeline, HTML/Markdown to PDF.
    behaviour: >
      Owns the only window and every IPC handler. File read/write handlers validate their arguments (absolute path,
      .pdf or a known export type, no device or UNC paths) before touching disk (FR6.5). Forwards engine calls to the
      worker unchanged; the worker enforces the allowed-action list. Builds print layouts per sheet so each printed
      sheet uses its own page orientation (FR6.7). Contains no environment-variable code-loading hook in published
      builds (FR6.6, ADR-004). Runs SettingsMigration for main-side files at start-up before reading recents (FR5.5).
      Opens the main window with sandbox on when the whole test suite and click-through tests pass with it, otherwise
      off with the reason in the architecture guide (FR6.5, ADR-005).
    responsibilities:
      - Window lifecycle, single-instance lock, quit guard for unsaved changes
      - IPC handlers for dialogs, file read/write, recents, window controls, locale
      - Print pipeline and offline HTML/Markdown to PDF conversion
    depends_on:
      - component: EngineWorker
        interaction: sends engine calls and receives results and progress events
        style: async
      - component: MarkdownConverter
        interaction: converts Markdown to HTML before printing it to PDF
        style: sync
      - component: SharedI18n
        interaction: menu and dialog text in the selected language
        style: sync
      - component: SharedPrintMath
        interaction: page ranges, paper, N-up, poster and booklet layout maths
        style: sync
      - component: SettingsMigration
        interaction: migrates main-side saved files (recent files list) from legacy names at start-up
        style: sync
      - component: RecoveryStore
        interaction: writes, lists and deletes crash-recovery drafts
        style: sync
    dependents:
      - component: PreloadBridge
        interaction: renderer requests arrive through the preload bridge over IPC
      - component: TestSuite
        interaction: click-through tests drive the test build of the main process
    external_dependencies:
      - name: Electron
        kind: other
        purpose: desktop runtime, windows, IPC, printing
      - name: Local file system
        kind: other
        purpose: reading and writing PDFs and exports chosen by the user
    entities:
      - name: RecentFilesList
        identifier: fileName
        attributes: [fileName, paths, maxEntries]
        references:
          - entity: SettingKeyMapping
            owned_by: SettingsMigration
            relationship: the list's legacy file name recentes.json is resolved through one mapping

  - name: EngineWorker
    summary: Background worker that holds one PDF engine per open document and runs engine actions and batch jobs.
    behaviour: >
      Dispatches only actions listed in EngineActionContract and refuses any other method name with a clear,
      translated error (FR6.5, ADR-002). Runs batch pipelines and never overwrites a source or existing file: a taken
      output name gets a suffix such as "name (processed).pdf", then "(processed 2)" and so on (FR6.3). Passes the
      selected UI language to the engine so messages and generated text are localised (FR6.10, ADR-009).
    responsibilities:
      - One engine session per open document
      - Allowed-action dispatch and argument checks
      - Batch processing across files, OCR recogniser cache, progress events
    depends_on:
      - component: PdfEngineCore
        interaction: runs the allowed engine actions
        style: sync
      - component: OcrPipeline
        interaction: creates and caches the text recogniser
        style: sync
      - component: SystemFontLocator
        interaction: supplies installed fonts to the engine
        style: sync
      - component: EngineActionContract
        interaction: checks every incoming action against the allowed list
        style: sync
    dependents:
      - component: MainProcess
        interaction: forwards engine calls from the renderer
    external_dependencies: []
    entities:
      - name: EngineSession
        identifier: docId
        attributes: [docId, engine, language]
      - name: BatchJob
        identifier: jobId
        attributes: [jobId, steps, sourcePaths, outputDir, outputNames]

  - name: SystemFontLocator
    summary: Finds installed Windows fonts that match a PDF font name.
    behaviour: >
      Builds and caches an index of installed fonts; returns null outside Windows. Unchanged by this round except
      renaming and comments (FR5).
    responsibilities:
      - Installed-font index and font-name matching
    depends_on:
      - component: TextAndFontServices
        interaction: parses font names for matching
        style: sync
    dependents:
      - component: EngineWorker
        interaction: gives the engine a font provider
    external_dependencies:
      - name: Windows registry and font folders
        kind: other
        purpose: list of installed fonts
    entities: []

  - name: MarkdownConverter
    summary: Converts a Markdown subset to escaped, print-styled HTML.
    behaviour: >
      Escapes all input. Uses the selected language for the document lang attribute and default title (FR6.10).
    responsibilities:
      - Markdown to HTML conversion
    depends_on: []
    dependents:
      - component: MainProcess
        interaction: Markdown to PDF conversion
    external_dependencies: []
    entities: []

  - name: PreloadBridge
    summary: The narrow bridge (window.papyrus) between the renderer and the main process.
    behaviour: >
      Exposes only named functions through contextBridge, renamed from window.papiro to window.papyrus (FR5.4).
      Uses only APIs available in a sandboxed preload, so the sandbox can be switched on (ADR-005).
    responsibilities:
      - Typed IPC functions and event subscriptions for the renderer
      - Drag-and-drop file path lookup
    depends_on:
      - component: MainProcess
        interaction: invokes IPC handlers and receives events
        style: async
      - component: SharedPrintMath
        interaction: print option types
        style: sync
    dependents:
      - component: RendererUtilities
        interaction: typed engine proxy over the bridge
      - component: RendererState
        interaction: file, recents and recovery calls
      - component: RendererShell
        interaction: window controls and events
      - component: RendererFeatureCommands
        interaction: dialogs and file operations for commands
    external_dependencies:
      - name: Electron contextBridge and ipcRenderer
        kind: other
        purpose: isolated bridge
    entities: []

  - name: RendererShell
    summary: Application layout, ribbon, sidebar, viewer, organiser, dialogs and theming.
    behaviour: >
      No behaviour change. Large files are split per FR4; user-facing text stays in SharedI18n.
    responsibilities:
      - Layout, keyboard shortcuts, viewer virtualisation, dialogs, backstage
    depends_on:
      - component: RendererState
        interaction: reads state and calls actions
        style: sync
      - component: RendererFeatureCommands
        interaction: runs command flows from the ribbon
        style: sync
      - component: PageInteraction
        interaction: renders pages in the viewer
        style: sync
      - component: PrintDialog
        interaction: opens the print dialog
        style: sync
      - component: RendererUtilities
        interaction: engine proxy and helpers
        style: sync
      - component: SharedI18n
        interaction: all visible text
        style: sync
      - component: PreloadBridge
        interaction: window controls and events
        style: async
    dependents: []
    external_dependencies:
      - name: React
        kind: other
        purpose: UI framework
    entities: []

  - name: RendererState
    summary: The app store - tabs, current document, preferences, dialogs, busy state and file actions.
    behaviour: >
      Creates a crash-recovery draft for every open tab with unsaved changes, not only the front tab (FR6.8).
      Runs SettingsMigration for saved preferences at start-up, so legacy papiro.* keys, including the saved
      handwritten signature, are read when the new key is missing (FR5.5). Before an action that rewrites a signed
      document, shows a warning with Cancel (FR6.2, ADR-006).
    responsibilities:
      - Tabs and per-tab snapshots, preferences, dialogs, toasts
      - Open, save, merge, undo/redo, search, OCR, recovery restore and dismiss
      - Auto-save of recovery drafts for every dirty tab
    depends_on:
      - component: RendererUtilities
        interaction: engine proxy and helpers
        style: sync
      - component: PreloadBridge
        interaction: file, recents and recovery calls
        style: async
      - component: SharedI18n
        interaction: text in the selected language
        style: sync
      - component: SettingsMigration
        interaction: reads preferences through the key mapping
        style: sync
    dependents:
      - component: RendererShell
        interaction: reads state and calls actions
      - component: RendererFeatureCommands
        interaction: reads the current document and runs actions
      - component: PageInteraction
        interaction: reads tool and page state
      - component: PrintDialog
        interaction: reads the current document
    external_dependencies:
      - name: Browser localStorage
        kind: other
        purpose: saved preferences and signature
    entities:
      - name: Tab
        identifier: tabId
        attributes: [tabId, path, title, dirty, snapshot]
      - name: UserPreferences
        identifier: storageKey
        attributes: [theme, uiLang, layout, readMode, ocrLang, ocrQuality, ocrCleanup, stampName, signature]
        references:
          - entity: SettingKeyMapping
            owned_by: SettingsMigration
            relationship: each saved preference is read through one key mapping

  - name: RendererFeatureCommands
    summary: Dialog-driven command flows such as protect, compress, batch, redact, sign and export.
    behaviour: >
      Split into one module per command group (FR4). Batch output names come from the worker's no-overwrite rule
      (FR6.3). Shows the signed-document warning before rewriting actions (FR6.2, ADR-006).
    responsibilities:
      - Command flows for every ribbon feature
    depends_on:
      - component: RendererState
        interaction: current document and actions
        style: sync
      - component: RendererUtilities
        interaction: engine proxy
        style: sync
      - component: PreloadBridge
        interaction: dialogs and file operations
        style: async
      - component: SharedI18n
        interaction: dialog text
        style: sync
    dependents:
      - component: RendererShell
        interaction: ribbon and backstage commands
    external_dependencies: []
    entities: []

  - name: PageInteraction
    summary: Per-page rendering, overlays, pointer tools and the inline text editor.
    behaviour: >
      Split into rendering, selection, pointer tools, inline editor and form widgets (FR4); no behaviour change.
    responsibilities:
      - Page canvas, overlays and pointer tools
      - Inline text editing
    depends_on:
      - component: RendererState
        interaction: tool and page state
        style: sync
      - component: RendererUtilities
        interaction: engine proxy for render and edit calls
        style: sync
      - component: TextAndFontServices
        interaction: font-name helpers
        style: sync
      - component: SharedI18n
        interaction: notices and labels
        style: sync
    dependents:
      - component: RendererShell
        interaction: viewer pages
    external_dependencies: []
    entities: []

  - name: PrintDialog
    summary: Print options with live preview.
    behaviour: >
      Split into options panel and preview (FR4). Default file names come from SharedI18n (FR6.10).
    responsibilities:
      - Print options and preview
    depends_on:
      - component: RendererState
        interaction: current document
        style: sync
      - component: RendererUtilities
        interaction: preview rendering
        style: sync
      - component: SharedPrintMath
        interaction: layout maths
        style: sync
      - component: SharedI18n
        interaction: labels
        style: sync
    dependents:
      - component: RendererShell
        interaction: opened from dialogs
    external_dependencies: []
    entities: []

  - name: RendererUtilities
    summary: Typed engine proxy, image helpers, password helper and read-aloud.
    behaviour: >
      The engine proxy is typed from EngineActionContract, so the renderer can only name allowed actions (ADR-002).
    responsibilities:
      - Engine proxy addressed by document id
      - Image normalisation, password strength, read-aloud
    depends_on:
      - component: PreloadBridge
        interaction: sends engine calls over the bridge
        style: async
      - component: EngineActionContract
        interaction: types and names of allowed actions
        style: sync
      - component: SharedI18n
        interaction: labels
        style: sync
    dependents:
      - component: RendererState
        interaction: engine proxy
      - component: RendererFeatureCommands
        interaction: engine proxy
      - component: PageInteraction
        interaction: engine proxy
      - component: PrintDialog
        interaction: engine proxy
      - component: RendererShell
        interaction: helpers
    external_dependencies: []
    entities: []

  - name: PdfEngineCore
    summary: The PdfEngine facade - one object with the same public methods, delegating to topic modules.
    behaviour: >
      Keeps the existing public method names and signatures, so callers do not change (ADR-001). The work moves into
      topic modules: document and save, pages, text and editing, annotations and redaction, security, optimise,
      decorate (header/footer, watermark, stamps), forms, export, render and print, OCR layer; each under about 500
      lines (FR4). Owner passwords use a cryptographically secure random source (FR6.4). Saves documents that carry
      digital signatures incrementally so signatures stay valid, and reports which actions need a full rewrite
      (FR6.2, ADR-006). Messages and generated text use the session language (FR6.10, ADR-009).
    responsibilities:
      - Public engine facade and its topic modules
      - Save policy for signed documents
      - Content-stream helpers and shared encoders (one WinAnsi encoder)
    depends_on:
      - component: TextAndFontServices
        interaction: fonts, text normalisation, Type 3 recovery
        style: sync
      - component: DigitalSignatures
        interaction: signing, verification and signed-document detection
        style: sync
      - component: DocumentFeatureHelpers
        interaction: redaction patterns, forms, watermarks, compare, tables, docx
        style: sync
      - component: OcrPipeline
        interaction: OCR text layer
        style: sync
      - component: SharedI18n
        interaction: localised messages and generated text
        style: sync
    dependents:
      - component: EngineWorker
        interaction: runs allowed actions
      - component: EngineActionContract
        interaction: the contract lists the facade's public methods and argument types
      - component: TestSuite
        interaction: engine tests
      - component: BuildTooling
        interaction: icon generation uses the engine's MuPDF export
    external_dependencies:
      - name: mupdf
        kind: third-party-api
        purpose: PDF parsing, rendering, editing and saving (including incremental save)
    entities:
      - name: PdfDocument
        identifier: docId
        attributes: [docId, pageCount, isEncrypted, hasSignatures, undoStack]
        references:
          - entity: EngineSession
            owned_by: EngineWorker
            relationship: each open PdfDocument belongs to one engine session

  - name: OcrPipeline
    summary: Neural (PaddleOCR via ONNX) and Tesseract text recognition with pre-processing.
    behaviour: >
      Unchanged behaviour; renaming, comments and messages only (FR5, FR6.10). The CPU-heavy tests may run in their
      own CI job (NFR1).
    responsibilities:
      - Recogniser factory, detection, recognition, orientation, pre-processing
    depends_on: []
    dependents:
      - component: EngineWorker
        interaction: recogniser creation
      - component: PdfEngineCore
        interaction: OCR text layer
      - component: TextAndFontServices
        interaction: Type 3 font recovery
      - component: TestSuite
        interaction: OCR tests
    external_dependencies:
      - name: onnxruntime-node
        kind: third-party-api
        purpose: neural model inference
      - name: tesseract.js
        kind: third-party-api
        purpose: fallback recognition
      - name: Bundled OCR models (models/ocr)
        kind: other
        purpose: PaddleOCR model files, listed in NOTICE
    entities: []

  - name: DigitalSignatures
    summary: A1 certificate signing and offline signature verification.
    behaviour: >
      Split into signing and verification (FR4). Verification checks the bytes of the file on disk, so an unchanged
      signed file is never reported as tampered (FR6.2). Signature appearance labels follow the selected language
      (FR6.10). Detects whether a document has signatures so the engine can choose incremental save (ADR-006).
    responsibilities:
      - Signing, verification, signed-document detection
    depends_on:
      - component: SharedI18n
        interaction: appearance labels and verification notes
        style: sync
    dependents:
      - component: PdfEngineCore
        interaction: sign, verify, detect signatures
      - component: TestSuite
        interaction: signature tests
    external_dependencies:
      - name: node-forge
        kind: third-party-api
        purpose: PKCS#12 and PKCS#7 handling
    entities:
      - name: SignatureField
        identifier: fieldName
        attributes: [fieldName, byteRange, signerName, signedRevision]
        references:
          - entity: PdfDocument
            owned_by: PdfEngineCore
            relationship: each signature field belongs to one document

  - name: TextAndFontServices
    summary: Font names, text normalisation, ToUnicode maps and Type 3 font repair and recovery.
    behaviour: >
      Split type3 into inspection/repair and recovery (FR4); no behaviour change.
    responsibilities:
      - Font-name parsing, text normalisation, Type 3 handling
    depends_on:
      - component: OcrPipeline
        interaction: recogniser for Type 3 recovery
        style: sync
    dependents:
      - component: PdfEngineCore
        interaction: fonts and text
      - component: SystemFontLocator
        interaction: font-name parsing
      - component: PageInteraction
        interaction: font-name helpers
      - component: DocumentFeatureHelpers
        interaction: font-name helpers
      - component: TestSuite
        interaction: font and Type 3 tests
    external_dependencies: []
    entities: []

  - name: DocumentFeatureHelpers
    summary: Redaction patterns, outline detection, comment summaries, forms, watermarks, compare, tables and docx.
    behaviour: >
      CSV exports neutralise cells starting with =, +, -, @, tab or carriage return (FR6.9); one CSV escaper replaces
      the two copies. Watermark removal still recognises legacy PapiroGS resource names (FR5.7). Generated headings,
      page separators and defaults follow the selected language (FR6.10).
    responsibilities:
      - Redaction patterns, forms, watermarks, compare, CSV and Word export helpers
    depends_on:
      - component: TextAndFontServices
        interaction: font-name helpers
        style: sync
      - component: SharedI18n
        interaction: generated text
        style: sync
    dependents:
      - component: PdfEngineCore
        interaction: feature helpers
      - component: TestSuite
        interaction: feature tests
    external_dependencies: []
    entities: []

  - name: SharedI18n
    summary: Translation dictionaries (pt, en, es) and formatting helpers.
    behaviour: >
      Split into an index (helpers, translate, key type) and one dictionary file per language (FR4.1). Gains the keys
      for engine messages and generated text (FR6.10). English placeholders are added beside {data}, {arquivo} and
      {tipo}, which keep working (FR5.6).
    responsibilities:
      - Dictionaries, interpolation, language resolution, number and date formatting
    depends_on: []
    dependents:
      - component: MainProcess
        interaction: text
      - component: RendererState
        interaction: text
      - component: RendererShell
        interaction: text
      - component: RendererFeatureCommands
        interaction: text
      - component: PageInteraction
        interaction: text
      - component: PrintDialog
        interaction: text
      - component: RendererUtilities
        interaction: text
      - component: PdfEngineCore
        interaction: engine messages and generated text
      - component: DigitalSignatures
        interaction: signature labels
      - component: DocumentFeatureHelpers
        interaction: generated text
      - component: TestSuite
        interaction: dictionary tests
    external_dependencies: []
    entities:
      - name: Dictionary
        identifier: language
        attributes: [language, keys]

  - name: SharedPrintMath
    summary: Print option types and layout maths.
    behaviour: >
      Adds per-sheet orientation for mixed-orientation jobs (FR6.7).
    responsibilities:
      - Page ranges, paper, scale, poster, N-up and booklet maths
    depends_on: []
    dependents:
      - component: MainProcess
        interaction: print layout
      - component: PreloadBridge
        interaction: types
      - component: PrintDialog
        interaction: layout maths
      - component: TestSuite
        interaction: print tests
    external_dependencies: []
    entities: []

  - name: EngineActionContract
    summary: New. The one shared list of engine actions the renderer may call, with their argument and result types.
    behaviour: >
      Lists every public PdfEngine method and worker special action by name. The worker refuses any other name and
      any call whose arguments fail basic checks, returning a translated error (FR6.5, ADR-002). The renderer proxy is
      typed from the same list, so adding an action means changing one place.
    responsibilities:
      - Allowed-action list and argument checks
    depends_on:
      - component: PdfEngineCore
        interaction: reads the facade's public method types
        style: sync
    dependents:
      - component: EngineWorker
        interaction: enforces the list
      - component: RendererUtilities
        interaction: types the engine proxy
    external_dependencies: []
    entities:
      - name: EngineAction
        identifier: name
        attributes: [name, argumentTypes, resultType]

  - name: SettingsMigration
    summary: New. Maps legacy saved names (Portuguese or papiro) to new names and migrates them once.
    behaviour: >
      At start-up, for each mapping, if the new name is missing and the legacy name exists, copies the value to the
      new name and leaves the legacy value in place; reads always try the new name first and then the legacy name
      (FR5.5, ADR-003). Covers recentes.json, every papiro.* preference including the saved signature, and saved
      values renamed under FR5.3 (for example compression levels in batch presets). Never deletes legacy data.
    responsibilities:
      - Key mapping table and one-time migration for main-side files and renderer preferences
    depends_on: []
    dependents:
      - component: MainProcess
        interaction: migrates the recent files list
      - component: RendererState
        interaction: migrates and reads preferences
    external_dependencies: []
    entities:
      - name: SettingKeyMapping
        identifier: legacyName
        attributes: [legacyName, newName, store, valueRenames]

  - name: RecoveryStore
    summary: New. Writes, lists and removes crash-recovery drafts with ids that are unique across sessions.
    behaviour: >
      Names each draft from the time plus a random part, so a new session never overwrites an older draft (FR6.1,
      ADR-007). Lists drafts written by version 1.0.2 (tab_<n> names) as well, so they are offered for restore after
      the upgrade (NFR4). Writes are atomic (write then rename).
    responsibilities:
      - Draft ids, draft index, atomic draft writes, legacy draft discovery
    depends_on: []
    dependents:
      - component: MainProcess
        interaction: recovery IPC handlers use the store
    external_dependencies:
      - name: Local file system (userData folder)
        kind: other
        purpose: draft files and index
    entities:
      - name: RecoveryDraft
        identifier: draftId
        attributes: [draftId, createdAt, sourcePath, title, isLegacy]
        references:
          - entity: Tab
            owned_by: RendererState
            relationship: each draft was saved from one tab

  - name: TestSuite
    summary: Unit and integration tests (node:test) and the click-through (end-to-end) tests.
    behaviour: >
      Test titles, messages and file names in English (FR5.2). Each bug fix adds a regression test that fails before
      the fix (FR6, NFR7). The click-through tests run against the separate test build only (ADR-004).
    responsibilities:
      - Unit, integration and click-through tests, fixtures, coverage report
    depends_on:
      - component: PdfEngineCore
        interaction: engine tests
        style: sync
      - component: OcrPipeline
        interaction: OCR tests
        style: sync
      - component: DigitalSignatures
        interaction: signature tests
        style: sync
      - component: TextAndFontServices
        interaction: font tests
        style: sync
      - component: DocumentFeatureHelpers
        interaction: feature tests
        style: sync
      - component: SharedI18n
        interaction: dictionary tests
        style: sync
      - component: SharedPrintMath
        interaction: print maths tests
        style: sync
      - component: MainProcess
        interaction: click-through tests drive the test build
        style: async
    dependents:
      - component: CiWorkflows
        interaction: runs the tests with coverage on every pull request
    external_dependencies: []
    entities: []

  - name: BuildTooling
    summary: Bundling, type check, packaging, icon generation, and now lint, format and the test build variant.
    behaviour: >
      Adds Prettier and ESLint (or Biome if typescript-eslint does not support the TypeScript version) with lint,
      format and format:check scripts and an .editorconfig (FR3). Produces two build variants from the same source:
      the published installer with no test hook, and a test build that includes the click-through hook (ADR-004).
      Keeps the installer identity and package name unchanged (FR5.8).
    responsibilities:
      - Scripts, bundling, packaging, style tooling, build variants
    depends_on:
      - component: PdfEngineCore
        interaction: icon generation uses the engine's MuPDF export
        style: sync
    dependents:
      - component: CiWorkflows
        interaction: runs install, type check, lint and build
    external_dependencies:
      - name: electron-vite, Vite, electron-builder, TypeScript
        kind: other
        purpose: build and packaging
      - name: ESLint and Prettier (or Biome)
        kind: other
        purpose: style checking and formatting
    entities:
      - name: BuildVariant
        identifier: name
        attributes: [name, includesTestHook, output]

  - name: CiWorkflows
    summary: New. GitHub Actions workflows - the pull request check and the manual click-through run.
    behaviour: >
      The pull request check runs on windows-latest with Node 24 (matching engines >=24.2): npm ci, type check, lint,
      tests with coverage report, build; a failing step fails the check; npm audit only warns (FR2.1-FR2.4). Must
      finish within about 20 minutes; if the OCR tests exceed it they move to a parallel job that still blocks the
      merge (NFR1). A second workflow, started by hand, builds the test build and runs the click-through tests
      (FR2.6). Dependabot configuration lives here too (FR2.5).
    responsibilities:
      - Pull request check, manual click-through workflow, Dependabot configuration
    depends_on:
      - component: BuildTooling
        interaction: install, type check, lint, build, test build
        style: sync
      - component: TestSuite
        interaction: unit tests with coverage and click-through tests
        style: sync
    dependents: []
    external_dependencies:
      - name: GitHub Actions (windows-latest runner)
        kind: other
        purpose: runs the checks
      - name: Dependabot
        kind: other
        purpose: dependency update and security alerts
    entities:
      - name: Workflow
        identifier: fileName
        attributes: [fileName, trigger, runner, steps]

  - name: ContributorDocumentation
    summary: New. Contributor-facing documents in English with Brazilian Portuguese versions.
    behaviour: >
      CONTRIBUTING, docs/ARCHITECTURE, docs/RELEASING, SECURITY, CODE_OF_CONDUCT, issue and pull request templates,
      NOTICE, and the README development section (FR1). English is the main version; each translated pair links to
      the other and is updated in the same pull request (FR1.9, NFR9). Commands named in the documents are re-checked
      against package.json at the end of the round, after the style tools exist (FR1.4). Explains how to switch on
      branch protection (FR2.7) and links the ideas list (FR7).
    responsibilities:
      - Contributor, architecture, release, security and community documents
    depends_on: []
    dependents: []
    external_dependencies: []
    entities:
      - name: Document
        identifier: path
        attributes: [path, language, translationOf]
```

## Component Diagram

```mermaid
graph TD
  RendererShell --> RendererState
  RendererShell --> RendererFeatureCommands
  RendererShell --> PageInteraction
  RendererShell --> PrintDialog
  RendererShell --> RendererUtilities
  RendererShell --> SharedI18n
  RendererShell --> PreloadBridge
  RendererState --> RendererUtilities
  RendererState --> PreloadBridge
  RendererState --> SharedI18n
  RendererState --> SettingsMigration
  RendererFeatureCommands --> RendererState
  RendererFeatureCommands --> RendererUtilities
  RendererFeatureCommands --> PreloadBridge
  RendererFeatureCommands --> SharedI18n
  PageInteraction --> RendererState
  PageInteraction --> RendererUtilities
  PageInteraction --> TextAndFontServices
  PageInteraction --> SharedI18n
  PrintDialog --> RendererState
  PrintDialog --> RendererUtilities
  PrintDialog --> SharedPrintMath
  PrintDialog --> SharedI18n
  RendererUtilities --> PreloadBridge
  RendererUtilities --> EngineActionContract
  RendererUtilities --> SharedI18n
  PreloadBridge -->|IPC| MainProcess
  PreloadBridge --> SharedPrintMath
  MainProcess -->|engine calls| EngineWorker
  MainProcess --> MarkdownConverter
  MainProcess --> SharedI18n
  MainProcess --> SharedPrintMath
  MainProcess --> SettingsMigration
  MainProcess --> RecoveryStore
  EngineWorker --> PdfEngineCore
  EngineWorker --> OcrPipeline
  EngineWorker --> SystemFontLocator
  EngineWorker -->|checks| EngineActionContract
  EngineActionContract --> PdfEngineCore
  SystemFontLocator --> TextAndFontServices
  PdfEngineCore --> TextAndFontServices
  PdfEngineCore --> DigitalSignatures
  PdfEngineCore --> DocumentFeatureHelpers
  PdfEngineCore --> OcrPipeline
  PdfEngineCore --> SharedI18n
  DigitalSignatures --> SharedI18n
  DocumentFeatureHelpers --> TextAndFontServices
  DocumentFeatureHelpers --> SharedI18n
  TextAndFontServices --> OcrPipeline
  TestSuite --> PdfEngineCore
  TestSuite --> OcrPipeline
  TestSuite --> DigitalSignatures
  TestSuite --> TextAndFontServices
  TestSuite --> DocumentFeatureHelpers
  TestSuite --> SharedI18n
  TestSuite --> SharedPrintMath
  TestSuite -->|test build| MainProcess
  BuildTooling --> PdfEngineCore
  CiWorkflows --> BuildTooling
  CiWorkflows --> TestSuite
  ContributorDocumentation
```

<!-- Text fallback: the renderer shell uses the renderer state, feature commands, page interaction, print dialog and renderer utilities; the renderer parts reach the main process only through the preload bridge over IPC. The renderer utilities type their engine proxy from the new EngineActionContract. The main process forwards engine calls to the engine worker, migrates saved names through the new SettingsMigration and stores recovery drafts through the new RecoveryStore. The engine worker checks each call against EngineActionContract and runs the PdfEngineCore facade, which uses text and font services, digital signatures, document feature helpers, the OCR pipeline and shared i18n. The test suite tests the engine parts and drives the test build of the main process; the new CiWorkflows run build tooling and the test suite; the new ContributorDocumentation stands alone. -->

## Component Summary

| Component | Purpose | Depends On | Dependents | Entities Owned |
|---|---|---|---|---|
| MainProcess | Window, IPC, files, print, HTML/MD to PDF | EngineWorker, MarkdownConverter, SharedI18n, SharedPrintMath, SettingsMigration, RecoveryStore | PreloadBridge, TestSuite | RecentFilesList |
| EngineWorker | Engine sessions, allowed-action dispatch, batch | PdfEngineCore, OcrPipeline, SystemFontLocator, EngineActionContract | MainProcess | EngineSession, BatchJob |
| SystemFontLocator | Installed-font matching | TextAndFontServices | EngineWorker | — |
| MarkdownConverter | Markdown to HTML | — | MainProcess | — |
| PreloadBridge | window.papyrus bridge | MainProcess, SharedPrintMath | RendererUtilities, RendererState, RendererShell, RendererFeatureCommands | — |
| RendererShell | Layout and dialogs | 7 renderer/shared components | — | — |
| RendererState | App store, recovery drafts for all tabs | RendererUtilities, PreloadBridge, SharedI18n, SettingsMigration | RendererShell, RendererFeatureCommands, PageInteraction, PrintDialog | Tab, UserPreferences |
| RendererFeatureCommands | Command flows | RendererState, RendererUtilities, PreloadBridge, SharedI18n | RendererShell | — |
| PageInteraction | Page rendering and tools | RendererState, RendererUtilities, TextAndFontServices, SharedI18n | RendererShell | — |
| PrintDialog | Print options and preview | RendererState, RendererUtilities, SharedPrintMath, SharedI18n | RendererShell | — |
| RendererUtilities | Typed engine proxy, helpers | PreloadBridge, EngineActionContract, SharedI18n | 5 renderer components | — |
| PdfEngineCore | Engine facade over topic modules | TextAndFontServices, DigitalSignatures, DocumentFeatureHelpers, OcrPipeline, SharedI18n | EngineWorker, EngineActionContract, TestSuite, BuildTooling | PdfDocument |
| OcrPipeline | Text recognition | — | EngineWorker, PdfEngineCore, TextAndFontServices, TestSuite | — |
| DigitalSignatures | Sign, verify, detect | SharedI18n | PdfEngineCore, TestSuite | SignatureField |
| TextAndFontServices | Fonts, text, Type 3 | OcrPipeline | PdfEngineCore, SystemFontLocator, PageInteraction, DocumentFeatureHelpers, TestSuite | — |
| DocumentFeatureHelpers | Redaction, forms, watermarks, CSV, docx | TextAndFontServices, SharedI18n | PdfEngineCore, TestSuite | — |
| SharedI18n | Dictionaries per language | — | 11 components | Dictionary |
| SharedPrintMath | Print maths | — | MainProcess, PreloadBridge, PrintDialog, TestSuite | — |
| EngineActionContract (new) | Allowed engine actions | PdfEngineCore | EngineWorker, RendererUtilities | EngineAction |
| SettingsMigration (new) | Legacy name mapping and migration | — | MainProcess, RendererState | SettingKeyMapping |
| RecoveryStore (new) | Unique recovery drafts | — | MainProcess | RecoveryDraft |
| TestSuite | Unit, integration, click-through tests | 8 components | CiWorkflows | — |
| BuildTooling | Build, package, style tools, build variants | PdfEngineCore | CiWorkflows | BuildVariant |
| CiWorkflows (new) | Pull request check, manual click-through run | BuildTooling, TestSuite | — | Workflow |
| ContributorDocumentation (new) | Contributor documents (EN + PT-BR) | — | — | Document |

## Entity Ownership

| Entity | Owning Component | Identifier | Attributes | References |
|---|---|---|---|---|
| RecentFilesList | MainProcess | fileName | fileName, paths, maxEntries | SettingKeyMapping (SettingsMigration) |
| EngineSession | EngineWorker | docId | docId, engine, language | — |
| BatchJob | EngineWorker | jobId | jobId, steps, sourcePaths, outputDir, outputNames | — |
| Tab | RendererState | tabId | tabId, path, title, dirty, snapshot | — |
| UserPreferences | RendererState | storageKey | theme, uiLang, layout, readMode, ocrLang, ocrQuality, ocrCleanup, stampName, signature | SettingKeyMapping (SettingsMigration) |
| PdfDocument | PdfEngineCore | docId | docId, pageCount, isEncrypted, hasSignatures, undoStack | EngineSession (EngineWorker) |
| SignatureField | DigitalSignatures | fieldName | fieldName, byteRange, signerName, signedRevision | PdfDocument (PdfEngineCore) |
| Dictionary | SharedI18n | language | language, keys | — |
| EngineAction | EngineActionContract | name | name, argumentTypes, resultType | — |
| SettingKeyMapping | SettingsMigration | legacyName | legacyName, newName, store, valueRenames | — |
| RecoveryDraft | RecoveryStore | draftId | draftId, createdAt, sourcePath, title, isLegacy | Tab (RendererState) |
| BuildVariant | BuildTooling | name | name, includesTestHook, output | — |
| Workflow | CiWorkflows | fileName | fileName, trigger, runner, steps | — |
| Document | ContributorDocumentation | path | path, language, translationOf | — |

## External Dependencies

| Component | Dependency | Kind | Purpose |
|---|---|---|---|
| MainProcess | Electron | other | desktop runtime, windows, IPC, printing |
| MainProcess | Local file system | other | user-chosen PDFs and exports |
| SystemFontLocator | Windows registry and font folders | other | installed fonts |
| PreloadBridge | Electron contextBridge and ipcRenderer | other | isolated bridge |
| RendererShell | React | other | UI framework |
| RendererState | Browser localStorage | other | preferences and signature |
| PdfEngineCore | mupdf | third-party-api | PDF parsing, rendering, editing, incremental save |
| OcrPipeline | onnxruntime-node | third-party-api | neural inference |
| OcrPipeline | tesseract.js | third-party-api | fallback recognition |
| OcrPipeline | Bundled OCR models | other | PaddleOCR model files |
| DigitalSignatures | node-forge | third-party-api | PKCS#12 and PKCS#7 |
| RecoveryStore | Local file system (userData) | other | draft files and index |
| BuildTooling | electron-vite, Vite, electron-builder, TypeScript | other | build and packaging |
| BuildTooling | ESLint and Prettier (or Biome) | other | style checking and formatting |
| CiWorkflows | GitHub Actions (windows-latest) | other | runs the checks |
| CiWorkflows | Dependabot | other | dependency alerts |

## Rationale

| Component | Why it is a separate building block |
|---|---|
| EngineActionContract | Distinct concern (the security boundary of engine calls) shared by two processes; one list instead of two drifting copies (ADR-002) |
| SettingsMigration | Distinct concern and lifecycle (runs once at start-up, then only as fallback); keeps legacy names out of every feature (ADR-003) |
| RecoveryStore | Distinct data ownership (recovery drafts) previously spread across main and the store; owning it makes unique ids and legacy discovery one place (ADR-007) |
| CiWorkflows | Distinct change rate and runtime (GitHub, not the app); owned separately from build scripts |
| ContributorDocumentation | Distinct audience (contributors) and change rule (bilingual pairs updated together) |
| PdfEngineCore | Stays one facade so callers do not change; its topic modules are internal (ADR-001) |
| Existing components | Kept as they are in component-inventory.md; this round changes their insides, not their boundaries |

**Alternatives Rejected** (detail in decisions.md): splitting PdfEngine into separately called objects (ADR-001); worker-only private-method blocking (ADR-002); checking legacy names at every use site (ADR-003); keeping a test hook in the published installer (ADR-004); a separate signature-preservation component (folded into PdfEngineCore and DigitalSignatures, ADR-006).

## Assumptions & Open Questions

- The `mupdf` package in use supports incremental save; if not, the warning-with-Cancel path applies to every save of a signed document and the owner is told (ADR-006).
- The preload uses only APIs available in a sandboxed preload; confirmed or refuted when the sandbox is tried (ADR-005).
