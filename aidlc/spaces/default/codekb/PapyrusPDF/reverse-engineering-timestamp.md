# Reverse Engineering Timestamp

## Run Record

- Date: 2026-11-29T11:53:59Z
- Commit: 3dfaf930d92a00058da6b6d3b1991377c981d507
- Intent: engineering-hardening
- Breadth: full scan (first scan, no prior store); depth: Standard
- Performed by: aidlc-developer-agent (code scan and synthesis; collaborators off)
- Test baseline recorded in code-quality-assessment.md: `npm run typecheck` could not run (no node_modules); `npm test` reported 19 tests, 9 pass, 10 fail, 0 skipped. 71 of the 80 declared cases did not load because `mupdf` is not installed.
- Left out unopened: node_modules/ (absent), out/ and dist/ (build output), models/ocr binaries, git-ignored test outputs and fixtures, binary images, AI-DLC's own install (.claude/, aidlc/).

## Scope of Analysis

```yaml
scope_version: 1
kind: full
intent: engineering-hardening
fingerprint: 4ccf8af0bb060bb286d790f3b60c9dc4830977d1
analyzed:
  paths:
    - ./
  components:
    - Main Process
    - Engine Worker
    - System Font Locator
    - Markdown Converter
    - Preload Bridge
    - Renderer Shell
    - Renderer State
    - Renderer Feature Commands
    - Page Interaction
    - Print Dialog
    - Renderer Utilities
    - PDF Engine Core
    - OCR Pipeline
    - Digital Signatures
    - Text and Font Services
    - Document Feature Helpers
    - Shared i18n
    - Shared Print Math
    - Test Suite
    - Build Tooling
    - OCR Models
shallow:
  paths:
    - src/engine/docx.ts
    - src/engine/fonts.ts
    - src/engine/type3.ts
    - src/engine/ocr-prep.ts
    - src/shared/i18n.ts
    - src/renderer/src/PageView.tsx
    - src/renderer/src/PrintDialog.tsx
    - src/renderer/src/Ribbon.tsx
    - src/renderer/src/Sidebar.tsx
    - src/renderer/src/Viewer.tsx
    - src/renderer/src/Dialogs.tsx
    - src/renderer/src/FileBackstage.tsx
    - src/renderer/src/TitleBar.tsx
    - src/renderer/src/styles.css
    - test/e2e.mjs
    - build/make-icon.ts
    - docs/
```
