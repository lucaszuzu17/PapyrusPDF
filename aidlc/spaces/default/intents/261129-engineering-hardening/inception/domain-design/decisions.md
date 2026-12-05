# Architecture Decision Records — Domain Design

Decisions for the PapyrusPDF engineering review, recorded from the answers in `domain-design-questions.md` (DQ1–DQ7) against `inception/requirements-analysis/requirements.md`, the code knowledge base (`aidlc/spaces/default/codekb/PapyrusPDF/architecture.md`, `component-inventory.md`) and `inception/practices-discovery/team-practices.md`. Components are named as in `components.md`.

| ADR | Title | Status |
|---|---|---|
| ADR-001 | Keep the PdfEngine facade and split its work into topic modules | Accepted |
| ADR-002 | One shared allowed-action contract for engine calls | Accepted |
| ADR-003 | Central start-up migration for legacy saved names | Accepted |
| ADR-004 | Separate test build for click-through tests; no hook in the published installer | Accepted |
| ADR-005 | Main-window sandbox switched on only if every test still passes | Accepted |
| ADR-006 | Incremental save for signed documents, warning before rewriting actions | Accepted |
| ADR-007 | Unique crash-recovery draft ids with legacy discovery | Accepted |
| ADR-008 | New components for engine contract, settings migration and recovery drafts | Accepted |
| ADR-009 | Engine receives the UI language to localise messages and generated text | Accepted |

## ADR-001: Keep the PdfEngine facade and split its work into topic modules

## Status: Accepted

- **Context** — `src/engine/core.ts` is 2,856 lines with about 90 methods in one class (code-quality-assessment.md). FR4.1 requires no source file over about 500 lines. The worker, the renderer proxy and the tests all call the engine through this one class.
- **Decision** — PdfEngineCore keeps the `PdfEngine` class with the same public methods and signatures. Each method delegates to a topic module (document and save, pages, text and editing, annotations and redaction, security, optimise, decorate, forms, export, render and print, OCR layer), each under about 500 lines. Shared helpers (one WinAnsi encoder, geometry, content-stream helpers) move to their own modules.
- **Consequences** — Positive: no caller changes, so the existing tests prove behaviour is unchanged (NFR3); the split can be done topic by topic. Negative: the facade stays a long list of one-line delegations; topic modules share the engine's MuPDF document through a context object, which must stay internal. Neutral: a later round can let callers use topic modules directly.
- **Alternatives Rejected** — (1) Separate engine objects called directly by the worker: cleaner boundaries, but every caller, the renderer proxy and most tests change at once, raising regression risk. (2) Only extract helpers: smallest change, but the class stays far above 500 lines and fails FR4.1.
- **Security** — no new surface; the allowed-action list (ADR-002) is built from the facade's public methods, so the facade is also the security boundary.

## ADR-002: One shared allowed-action contract for engine calls

## Status: Accepted

- **Context** — The engine RPC dispatches any method name, including TypeScript-private ones, with no argument checks (R5, FR6.5).
- **Decision** — A new EngineActionContract lists every public engine action and worker special action with argument and result types. The worker refuses any other name, and any call whose arguments fail basic checks, with a translated error. The renderer's engine proxy is typed from the same list.
- **Consequences** — Positive: one place to add an action; the renderer cannot name an internal method; mistakes surface as clear errors. Negative: every new engine method needs one entry in the contract. Neutral: argument checks start basic (types, ranges, known enums) and can tighten later.
- **Alternatives Rejected** — (1) Worker blocks only methods marked private: works by naming convention, with nothing stopping new internal methods from being reachable. (2) Leave it open: keeps the Medium risk.
- **Security** — narrows the main-process attack surface if the renderer is ever compromised; refusals are not logged with document content.

## ADR-003: Central start-up migration for legacy saved names

## Status: Accepted

- **Context** — FR5.4/FR5.5 rename Portuguese and "papiro" names, but `recentes.json`, the `papiro.*` preferences (including the saved handwritten signature) and some saved values (FR5.3) live on users' computers. The project rule forbids renaming a saved name without keeping the old one working.
- **Decision** — A new SettingsMigration component holds one mapping table (legacy name to new name, plus value renames). At start-up, main and renderer each run it: when the new name is missing and the legacy name exists, the value is copied to the new name; reads try the new name, then the legacy name. Legacy values are never deleted.
- **Consequences** — Positive: one tested place for all compatibility; features use only new names; downgrading to 1.0.2 still finds the old values. Negative: legacy values stay on disk; the table must be updated with every future rename. Neutral: the legacy fallback can be removed in a later major version.
- **Alternatives Rejected** — (1) Check both names at every use site: scattered, easy to miss one, hard to test. (2) Keep the old names: contradicts the owner's renaming decision (RQ4).
- **Security** — the saved signature image is copied, not exposed; no data leaves the machine (offline rule).

## ADR-004: Separate test build for click-through tests; no hook in the published installer

## Status: Accepted

- **Context** — The installed app loads and runs any module named by `PAPIRO_E2E` with `PAPIRO_E2E_PACKAGED=1` (R6). The release smoke test (`npm run e2e:dist`) uses that hook on the packaged build (team-practices.md, Deployment).
- **Decision** — BuildTooling produces two variants from the same source: the published installer, compiled without the test hook (the hook code is removed at build time), and a test build that includes it. The smoke test and the manual CI click-through workflow run against the test build.
- **Consequences** — Positive: the published app has no way to load outside code. Negative: the smoke test checks a build that differs from the shipped one only by the hook, so a packaging defect specific to the shipped build could slip through; mitigated by also launching the published installer once by hand in the release checklist. Neutral: the release checklist and `e2e:dist` script change.
- **Alternatives Rejected** — (1) Keep the hook but accept only a test file inside the install folder via a command-line flag: smaller change, but the hook still ships and anyone who can write to the install folder can use it. (2) Drop the packaged smoke test: loses the only check of the packaged app.
- **Security** — removes a code-execution path from every user installation.

## ADR-005: Main-window sandbox switched on only if every test still passes

## Status: Accepted

- **Context** — The main window runs with `sandbox: false` (R5). Electron's sandbox limits the preload to a subset of APIs, which might break the bridge.
- **Decision** — Try `sandbox: true`. Keep it if the whole test suite and the click-through tests pass; otherwise keep `sandbox: false` and record the blocking reason in `docs/ARCHITECTURE.md`.
- **Consequences** — Positive: stronger isolation when it works; an honest record when it does not. Negative: the outcome is not known until the build. Neutral: contextIsolation and nodeIntegration stay as they are (already safe).
- **Alternatives Rejected** — (1) Sandbox on regardless, rewriting the bridge: may change behaviour, against NFR3. (2) Keep it off: leaves a known hardening gap unexplored.
- **Security** — reduces what renderer code can reach if compromised; the decision and its reason are documented either way.

## ADR-006: Incremental save for signed documents, warning before rewriting actions

## Status: Accepted

- **Context** — Every save rewrites the whole file, silently breaking digital signatures, and verification can then report an intact file as tampered (R2, FR6.2).
- **Decision** — DigitalSignatures detects whether a document has signatures. For such documents PdfEngineCore saves incrementally (appending changes) for changes that can be appended: comments, highlights, notes, form filling, adding a signature. Before an action that must rewrite the file — deleting, moving or rotating pages, compress, redact, flatten, password protection, watermark removal, sanitise, and editing existing text — RendererState shows a warning with Cancel. Verification reads the bytes on disk. If incremental save is not available in the `mupdf` package, every save of a signed document shows the warning.
- **Consequences** — Positive: signatures stay valid for ordinary edits; users are never surprised. Negative: incremental saves make files grow; the list of rewriting actions must be kept current as features change. Neutral: no separate component; the policy lives where save and signature knowledge already are.
- **Alternatives Rejected** — (1) Warn before every save of a signed PDF: simpler, but users would see warnings for harmless changes and learn to ignore them. (2) A separate signature-preservation component: adds a boundary between two parts that always change together.
- **Security** — preserves document integrity evidence; verification no longer gives false "tampered" results.

## ADR-007: Unique crash-recovery draft ids with legacy discovery

## Status: Accepted

- **Context** — Draft ids are `tab_<n>` and tab ids restart at 1 each session, so a new draft can overwrite an unrestored one (R1, FR6.1); only the front tab is auto-saved (R8, FR6.8); NFR4 requires 1.0.2 drafts to survive the upgrade.
- **Decision** — A new RecoveryStore names each draft from the time plus a random part and writes atomically. It also lists drafts named `tab_<n>` from 1.0.2, marked as legacy, so they are offered for restore. RendererState auto-saves every dirty tab.
- **Consequences** — Positive: no draft is ever overwritten by a later session; old drafts are not lost. Negative: more drafts may accumulate; they are removed when restored, dismissed or when the document is saved. Neutral: the draft index format gains an id field.
- **Alternatives Rejected** — (1) Unique ids, ignoring 1.0.2 drafts: simpler, but breaks NFR4. (2) Keep numbering but read the highest number at start: still collides when two windows or crashes interleave.
- **Security** — drafts stay in the user's profile folder; no change in exposure.

## ADR-008: New components for engine contract, settings migration and recovery drafts

## Status: Accepted

- **Context** — FR5.5, FR6.1 and FR6.5 add concerns that today are spread across the main process, the worker and the renderer store.
- **Decision** — Add EngineActionContract, SettingsMigration and RecoveryStore as their own components, plus CiWorkflows and ContributorDocumentation for the new non-app deliverables. All other boundaries stay as in component-inventory.md.
- **Consequences** — Positive: each new concern is testable in isolation and owned once. Negative: three more small modules to know about. Neutral: the dependency graph stays acyclic.
- **Alternatives Rejected** — (1) Fold each concern into MainProcess or RendererState: those are already over 500 lines and would grow. (2) One combined "compatibility" component for migration and recovery: two different data owners and change rates in one place.
- **Security** — EngineActionContract is the security-relevant one (ADR-002); the others hold no secrets beyond the saved signature image.

## ADR-009: Engine receives the UI language to localise messages and generated text

## Status: Accepted

- **Context** — About 33 engine error messages and generated document text (copy labels, signature appearance, comment summaries, CSV separators, dates) are Portuguese only (R10, FR6.10).
- **Decision** — The worker passes the selected UI language to each engine session; PdfEngineCore, DigitalSignatures and DocumentFeatureHelpers use SharedI18n for messages and generated text, and format dates with that language.
- **Consequences** — Positive: one dictionary for all text; generated documents match the user's language. Negative: the engine now depends on SharedI18n; language changes apply to new operations, not to text already written into documents. Neutral: tests gain per-language checks.
- **Alternatives Rejected** — (1) Engine throws error codes and the renderer translates them: works for errors, but text written into documents is produced inside the engine and still needs the language. (2) Keep Portuguese and translate only errors: leaves generated text wrong in English and Spanish.
- **Security** — none; no user data in messages beyond what is shown today.
