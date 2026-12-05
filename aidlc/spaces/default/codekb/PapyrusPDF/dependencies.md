# Dependencies — PapyrusPDF

Versions and licences of the libraries are in technology-stack.md. This file records **who depends on what**.

## External Dependencies by Consumer

| External package | Imported by | Runtime location | Notes |
|---|---|---|---|
| mupdf | engine/core.ts, sign.ts, tier1.ts, forms.ts, watermarks.ts, compare.ts, fonts.ts, type3.ts, ocr-paddle.ts, ocr-prep.ts; build/make-icon.ts and tests (through the core.ts re-export) | engine worker thread (WASM) | externalized from the bundle (`externalizeDeps`); loaded from node_modules at run time |
| onnxruntime-node | engine/ocr-paddle.ts | engine worker (native addon) | needs a platform binary; CI must install it for the OS that runs the tests |
| tesseract.js | engine/ocr-node.ts | engine worker (spawns its own worker) | install script blocked by `allowScripts` |
| @tesseract.js-data/{por,eng,spa} | engine/ocr-node.ts (`require.resolve` of package.json, then `.traineddata.gz`) | copied to `userData/ocr-cache/<quality>/` | |
| node-forge | engine/sign.ts | engine worker | pure JS |
| electron | main/index.ts, preload/index.ts, test/run-e2e.mjs | main / preload | dev dependency; packaged by electron-builder |
| react, react-dom | renderer/src/*.tsx | renderer bundle | |
| Node built-ins | `node:fs`, `node:path`, `node:url`, `node:os`, `node:worker_threads`, `node:child_process` (system-fonts `reg query`), `node:zlib` (docx), `node:module` (createRequire) | main / worker / tests | |
| Browser APIs | Canvas 2D, `createImageBitmap`, Web Speech (`speechSynthesis`), IntersectionObserver, ResizeObserver, `crypto.getRandomValues`, `localStorage`, Clipboard | renderer | |
| OS | Windows registry (`reg.exe`), `%WINDIR%\Fonts`, `%LOCALAPPDATA%` font folders, printers through Chromium | main / worker | `findSystemFont` returns `null` outside win32 |

## Internal Module Dependency Graph

```mermaid
flowchart TD
  RS["renderer shell (App, Ribbon, Viewer, Sidebar, Dialogs, ...)"] --> ST["renderer/state.tsx"]
  RS --> FT["renderer/features.ts"]
  RS --> PV["renderer/PageView.tsx"]
  RS --> PD["renderer/PrintDialog.tsx"]
  FT --> ST
  PV --> ST
  PD --> ST
  ST --> API["renderer/api.ts"]
  FT --> API
  PV --> API
  PD --> API
  ST --> IMG["renderer/images.ts"]
  ST --> TTS["renderer/tts.ts"]
  FT --> IMG
  FT --> PW["renderer/password.ts"]
  TTS --> API
  API -.->|"types only"| TY["engine/types.ts and core.ts types"]
  PV --> FN["engine/fontname.ts"]
  RS --> I18N["shared/i18n.ts"]
  PD --> PT["shared/print-types.ts"]
  PRE["preload/index.ts"] -.->|"types"| PT
  ENV["renderer/env.d.ts"] -.->|"PapiroApi type"| PRE
  MAIN["main/index.ts"] --> WK["main/engine-worker.ts"]
  MAIN --> MDC["main/markdown.ts"]
  MAIN --> I18N
  MAIN --> PT
  WK --> CORE["engine/core.ts"]
  WK --> OCRN["engine/ocr-node.ts"]
  WK --> SYS["main/system-fonts.ts"]
  SYS --> FN
  CORE --> CMP["engine/compare.ts"]
  CORE --> DOCX["engine/docx.ts"]
  CORE --> FN
  CORE --> FNT["engine/fonts.ts"]
  CORE --> FRM["engine/forms.ts"]
  CORE --> PREP["engine/ocr-prep.ts"]
  CORE --> SIGN["engine/sign.ts"]
  CORE --> TAB["engine/tables.ts"]
  CORE --> T1["engine/tier1.ts"]
  CORE --> T3["engine/type3.ts"]
  CORE --> WM["engine/watermarks.ts"]
  OCRN --> PAD["engine/ocr-paddle.ts"]
  FNT --> FN
  T1 --> FN
  T3 -.->|"Recognizer type"| CORE
  PAD -.->|"types"| CORE
  OCRN -.->|"types"| CORE
```

<!-- Text fallback: renderer shell modules depend on state.tsx, features.ts, PageView.tsx and PrintDialog.tsx; those depend on api.ts (the engine proxy), which imports only engine types. PageView imports engine/fontname.ts helpers; renderer modules use shared/i18n.ts and PrintDialog uses shared/print-types.ts. preload imports print types; renderer env.d.ts imports the PapiroApi type from preload. main/index.ts depends on engine-worker.ts, markdown.ts, shared/i18n.ts and shared/print-types.ts. engine-worker.ts depends on engine/core.ts, engine/ocr-node.ts and main/system-fonts.ts (which uses engine/fontname.ts). core.ts imports compare, docx, fontname, fonts, forms, ocr-prep, sign, tables, tier1, type3 and watermarks. ocr-node uses ocr-paddle. fonts and tier1 use fontname. type3, ocr-paddle and ocr-node import types back from core.ts (type-only cycles). -->

### Cross-layer rules observed

- The renderer never imports runtime code from `src/main` or Node built-ins. From `src/engine` it imports **types** (api.ts) plus one runtime module, `fontname.ts`, which has no dependencies.
- The engine never imports Electron, React or `src/main`.
- `src/shared` imports nothing internal.

### Cycles

- Type-only cycles: `core.ts` ↔ `type3.ts`, `ocr-paddle.ts`, `ocr-node.ts` (these import the `Recognizer` and `OcrWord` types from core.ts while core.ts imports their functions). There is no runtime cycle, because the imports are `import type`. Moving `Recognizer`/`OcrWord` into `types.ts` would remove the cycles.
- `state.tsx` ↔ `images.ts` (images imports the `Stamp` type from state) and `features.ts` → `state.tsx` (`ocrLangOptions`, types). Both are type or one-way imports. There is no runtime cycle.

## Licence Considerations

- **AGPL-3.0-or-later** (mupdf) sets the licence of the whole application. The repository LICENSE is AGPL-3.0 and README credits each component.
- node-forge is dual-licensed (BSD-3-Clause OR GPL-2.0); the BSD option is compatible.
- The PaddleOCR models (Apache-2.0) are redistributed in models/ocr, but there is **no NOTICE or licence file** next to them, which Apache-2.0 redistribution expects.
- The packaged app includes the full `node_modules` of runtime dependencies (`asar: false`), so their licence files ship with it.

## Dependency Risks

- Caret ranges on fast-moving majors (Electron 45, Vite 8, TypeScript 7, React 19). The lockfile pins versions, but there is no automated update or audit (no Dependabot, no `npm audit` in CI).
- Native module (onnxruntime-node) plus WASM (mupdf): CI and contributors need a supported platform; the documented one is Windows.
- tesseract.js install scripts are disabled (`allowScripts`), so the bundled traineddata packages are relied on instead of downloads, which keeps it offline.
