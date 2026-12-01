# Technology Stack — PapyrusPDF

Versions are those resolved in package-lock.json (lockfile v3, 422 packages) at commit 3dfaf93. The package.json ranges are caret (`^`). Licences come from the lockfile.

## Languages and Runtime

| Item | Version / setting | Notes |
|---|---|---|
| TypeScript | 7.0.2 | `strict`, target/lib ES2023 + DOM, `module: ESNext`, `moduleResolution: Bundler`, `jsx: react-jsx`, `noEmit`, `allowImportingTsExtensions`, `isolatedModules`, `types: ["node", "electron-vite/node"]` |
| JavaScript modules | ESM (`"type": "module"`) | test/e2e.mjs and run-e2e.mjs are plain ESM JS |
| Node.js | `engines.node >= 24.2` (scan host: v24.22.3) | tests run `.ts` directly through Node type stripping (`node --test test/*.test.ts`) |
| CSS | one stylesheet (styles.css) | custom properties for light/dark themes |
| Target OS | Windows 10/11 x64 | registry font lookup, NSIS installer, `ms-settings:` deep link |

## Application Frameworks

| Library | Version | Licence | Role |
|---|---|---|---|
| electron | 45.3.2 | MIT | desktop runtime (main, preload, renderer, `worker_threads`, printing, `printToPDF`) |
| react, react-dom | 19.3.1 | MIT | renderer UI (function components, hooks, one context store) |

## Domain Libraries (runtime `dependencies`)

| Library | Version | Licence | Role |
|---|---|---|---|
| mupdf (Artifex, JS/WASM) | 1.28.6 | AGPL-3.0-or-later | PDF parse, render, structured text, edit, journal (undo), redaction, encryption, SVG writer |
| onnxruntime-node | 1.31.1 | MIT | CPU inference of the PaddleOCR ONNX models |
| tesseract.js | 7.0.0 | Apache-2.0 | fallback OCR engine (worker) |
| @tesseract.js-data/por, eng, spa | 1.0.0 | MIT | traineddata for Portuguese, English, Spanish (4.0.0 best_int and fast) |
| node-forge | 1.4.4 | BSD-3-Clause OR GPL-2.0 | PKCS#12, X.509, PKCS#7/CMS signing and verification, SHA digests |

## Build and Tooling (`devDependencies`)

| Tool | Version | Role |
|---|---|---|
| electron-vite | 6.0.0 | three-target bundling (main, preload, renderer), `?nodeWorker` imports, dev server |
| vite | 8.3.8 | bundler under electron-vite |
| @vitejs/plugin-react | 6.3.0 | React transform for the renderer |
| electron-builder | 26.18.0 | NSIS x64 installer, file association, `extraFiles` licence copy |
| @types/node | 26.6.6 | Node typings |
| @types/react, @types/react-dom | 19.3.0 | React typings |
| @types/node-forge | 1.3.14 | forge typings |
| Node test runner | built into Node 24 | `node:test` + `node:assert/strict` |

## Bundled Data and Models

| Asset | Size | Source / licence (per README) |
|---|---|---|
| models/ocr/det.onnx | 4.7 MB | PP-OCRv4 mobile DBNet++ detector, Apache-2.0 |
| models/ocr/rec_latin.onnx | 7.9 MB | PP-OCRv5 Latin SVTR recogniser, Apache-2.0 |
| models/ocr/doc_ori.onnx | 6.8 MB | PP-LCNet document orientation, Apache-2.0 |
| models/ocr/dict_latin.txt | 1.6 KB | CTC dictionary |

## Packaging Configuration (package.json `build`)

- `appId: local.papiro.pdf`, `productName: PapyrusPDF`, output `dist/`, resources from `build/`.
- `files`: `out/**`, `models/ocr/**`, `package.json`. `extraFiles`: LICENSE → `LICENSE.PapyrusPDF.txt`.
- `asar: false`; `electronLanguages: pt-BR, en-US, es`.
- NSIS: assisted (not one-click), per-user, install directory can be changed, desktop and Start-menu shortcuts, installer languages pt_BR/en_US/es_ES, app data kept on uninstall.
- `fileAssociations`: `.pdf` (role Editor).
- No code-signing certificate, publisher or auto-update (`publish`) configuration.
- `allowScripts`: install scripts disabled for `tesseract.js` and `electron-winstaller`. `postinstall`: `install-electron`.

## Not Present

There is no linter (ESLint), formatter (Prettier), EditorConfig, coverage tool, CI service, commit hooks (husky/lint-staged), Dependabot/Renovate, container image or cloud infrastructure. The impact on quality is assessed in code-quality-assessment.md.
