# API Documentation — PapyrusPDF

PapyrusPDF exposes no HTTP, GraphQL or gRPC endpoints and makes no outbound network calls. Its APIs are in-process contracts:

1. **Renderer ↔ Main IPC** (Electron `ipcMain.handle/on`, `webContents.send`), wrapped by the **preload bridge** `window.papiro`.
2. **Main ↔ Engine worker** messages (`worker.postMessage` / `parentPort`).
3. **Engine RPC**: the `PdfEngine` method surface, reached through IPC channel `engine` and typed in `src/renderer/src/api.ts`.
4. **OS integration**: command-line PDF argument, single-instance hand-off, `.pdf` file association, environment variables.

## 1. Preload Bridge and IPC Channels

`contextBridge.exposeInMainWorld("papiro", api)` (src/preload/index.ts). Its type is `PapiroApi = typeof api` and it is declared on `Window` in src/renderer/src/env.d.ts. `invoke` calls return Promises. Errors thrown in main reach the renderer as `Error invoking remote method '<ch>': Error: <msg>`, and `errText()` in state.tsx strips that prefix.

### Renderer → Main (invoke unless marked `send`)

| Bridge member | Channel | Request | Response | Notes |
|---|---|---|---|---|
| `engine(doc, method, ...args)` | `engine` | tab id, method name, args array | method result | generic RPC to the worker (section 3) |
| `openDialog(opts?)` | `open-dialog` | `{title?, images?, multi?, anyFile?, pfx?, webDoc?}` | `FileData[]` `{path,name,bytes}` | E2E hooks can pre-answer |
| `readFile(path)` | `read-file` | absolute path | `FileData` | **no path restriction** |
| `saveDialog(suggested, kind)` | `save-dialog` | default path, `pdf\|png\|jpg\|docx\|txt\|csv\|md\|any` | path or `null` | |
| `folderDialog()` | `folder-dialog` | — | path or `null` | |
| `writeFile(path, bytes)` | `write-file` | path, `Uint8Array` | `true` | atomic: `<path>.papiro-<pid>-<ts>.tmp` then rename; **no path restriction** |
| `checkWritable(path)` | `check-writable` | path | `true` or throws | opens `r+`, or writes and deletes a probe file |
| `joinPath(...parts)` | `join-path` | strings | joined path | |
| `showInFolder(path)` | `show-in-folder` | path | void | `shell.showItemInFolder` |
| `openExternal(url)` | `open-external` | URL | void or `false` | only `http(s)://` and `mailto:` |
| `convertToPdf(opts)` | `convert-to-pdf` | `{path, pageSize?: "A4"\|"Letter", landscape?}` | `{name, bytes}` | offline hidden window; `.md` goes through markdown.ts |
| `recoveryList()` | `recovery-list` | — | `RecoveryMeta[]` | empty in E2E |
| `recoverySave(entry)` | `recovery-save` | `{id, name, origPath, bytes}` | `true` | writes `userData/recovery/<id>.pdf` + `index.json` |
| `recoveryLoad(id)` | `recovery-load` | id | `{name, origPath, bytes}` or `null` | |
| `recoveryDelete(id)` | `recovery-delete` | id | `true` | |
| `recoveryClear()` | `recovery-clear` | — | `true` | |
| `setState(s)` | `state` (**send**) | `{dirty, title, doc}` | — | sets window title, quit-guard dirty flag, default engine doc |
| `setFullScreen(on)` | `set-fullscreen` | boolean | current state | |
| `winMinimize/winMaximize/winClose/winIsMaximized` | `win-minimize`, `win-maximize`, `win-close`, `win-is-maximized` | — | void / boolean | frameless window buttons |
| `takePendingPath()` | `take-pending-path` | — | path or `null` | renderer calls it once it listens to `open-path` |
| `pathForFile(file)` | (none, `webUtils.getPathForFile`) | `File` | path or `""` | runs in the preload |
| `print(doc, optsOrPages?)` | `print` | `PrintJobOptions` or legacy `number[]` | `{ok, reason?, pages}` | section 1.1 |
| `getPrinters()` | `get-printers` | — | `PrinterInfo[]` | |
| `openDefaultApps()` | `open-default-apps` | — | void | opens `ms-settings:defaultapps` |
| `isE2e()` | `is-e2e` | — | boolean | true only with an E2E `printTo` hook |
| `recentList()` | `recent-list` | — | `Recent[]` `{path,name,page,when}` | from `userData/recentes.json` |
| `recentAdd(path)` | `recent-add` | path | last page number | keeps 12; `app.addRecentDocument` |
| `recentPage(path, page)` | `recent-page` (**send**) | path, page | — | |
| `recentRemove(path)` / `recentClear()` | `recent-remove` / `recent-clear` | path / — | `Recent[]` | |
| `getSystemLocale()` | `get-locale` | — | `app.getLocale()` | |
| `setUiLang(pref)` | `set-lang` | `"auto"\|"pt"\|"en"\|"es"` | void | language of main-process dialogs |

### Main → Renderer events (`webContents.send`; bridge subscriptions return an unsubscribe function)

| Bridge member | Channel | Payload | Source |
|---|---|---|---|
| `onOpenPath(cb)` | `open-path` | path | second instance opened a PDF |
| `onWinMaximized(cb)` | `win-maximized` | boolean | window maximize/unmaximize |
| `onFullScreen(cb)` | `fullscreen` | boolean | enter/leave full screen |
| `onProgress(cb)` | `progress` | `{label, done, total}` | worker `progress()` (labels are Portuguese and not displayed) |
| `onOcrProgress(cb)` | `ocr-progress` | `{page, done, total}` | worker `ocrPages` |

### 1.1 Print contract

`PrintJobOptions` (src/shared/print-types.ts) has these fields: `printer, copies, collate, grayscale, printAsImage, showBorder, rangeMode (all|current|view|custom), customRange, subset (all|odd|even), reverse, currentPage, handling (scale|poster|multiple|booklet), scaleMode (none|fit|shrink|custom), customScale, choosePaperByPdfSize, tileScale, tileOverlapMm, tileCutMarks, pagesPerSheet (2|4|6|9|16), multipleOrder, multipleBorder, bookletSubset, bookletBinding, duplex, duplexEdge, autoRotate, autoCenter, orientation, paperSize (A4|Letter|A3|Legal|A5), printWhat (docAndAnnots|docOnly), systemDialog?`. Result: `{ok, reason?, pages}`; `reason: "no-pages"` when the range is empty.

## 2. Main ↔ Engine Worker Messages

| Direction | Shape | Meaning |
|---|---|---|
| main → worker | `{id, doc, method, args}` | call `method` on the tab's engine; `method === "dispose"` closes and forgets that tab's engine |
| worker → main | `{id, result}` or `{id, error: string}` | reply; a result with an `rgba: Uint8ClampedArray` transfers its buffer |
| worker → main | `{event, data}` | relayed to the renderer as `webContents.send(event, data)` (`progress`, `ocr-progress`) |
| worker `error`/`exit` | — | main rejects all pending calls with `main.engineDead` and refuses later calls (no restart) |

`workerData = { ocrCache: <userData>/ocr-cache }`.

## 3. Engine RPC Surface (`api.ts` → `PdfEngine` / worker specials)

DTOs are in src/engine/types.ts; `ProtectOptions`, `HeaderFooterSpec`, `WatermarkSpec`, `ImagePageOptions` and `MarginPos` are in core.ts. Coordinates are in MuPDF page space (points, top-left origin, y down). Mutating calls return `DocInfo` unless noted, and each one is a single undo step.

| Group | Methods (args → result) |
|---|---|
| Document | `open(bytes, name)→DocInfo`, `needsPassword()→bool`, `unlock(pw)`, `cancelOpen()`, `reopen(bytes, title, pw?)`, `markModified()`, `info()`, `save()→bytes`, `peekBytes()→bytes`, `undo()`, `redo()`, `setTitle(t)` |
| View/Text | `render(page, scale)→{width,height,rgba}`, `pageText(page)→TextBlock[]`*, `search(q)→SearchHit[]`*, `scannedPages()→number[]`* |
| Annotations | `annotations(page)`, `allAnnotations()`, `addAnnotation(page, NewAnnot, author)`, `deleteAnnotation(page, id)`, `setAnnotationContents(page, id, text)`, `applyAllRedactions()→{pages,info}`, `redactByPatterns(SmartRedactRequest)→SmartRedactResult`*, `commentsSummary()`*, `exportCommentsSummary(fmt)→bytes`, `saveCommentsSummary(path, fmt)→size`* |
| Forms | `fields(page)`, `setField(page, id, value)`, `createField(CreateFieldSpec)→{id,info}`, `deleteField(page, id)`, `autoDetectFields(page)→{created,info}`* |
| Pages | `rotatePages(pages, deg)`, `deletePages(pages)`, `reorderPages(order)`, `insertBlankPage(at)`, `insertFromPdf(bytes, at)`, `extractPages(pages)→bytes`, `split(every)→bytes[]`, `cropPages(pages, CropMargins)`, `normalizePageSizes(pages, "A4"\|"Carta")`, `setPageLabelRules(rules)`, `clearPageLabels()`, `addBatesNumbering(BatesSpec)→{nextNumber,info}` |
| Edit/Decorate | `editText(EditTextRequest)→EditTextResult`, `replaceText(needle, rep, {page?, matchCase?})→{count,pages,info}`*, `addImageToPage(page, rect, bytes)`, `addHeaderFooter(HeaderFooterSpec)` (tokens `{p} {n} {total} {data} {arquivo}`), `addWatermark(WatermarkSpec)`, `removeWatermarks()→{removed,pages,info}`, `imagesToPdf(images, opts, title)`, `insertImages(images, at, opts)`, `flatten()→{count,info}`, `sanitizeMetadata()→{removed,info}`, `setOutline(nodes)`, `autoOutline()→{count,info}`* |
| Protect/Optimise | `exportProtected(ProtectOptions)→bytes`, `exportUnprotected()→bytes`, `exportCompressed("leve"\|"media"\|"forte")`, `exportOptimized(OptimizeOptions)→OptimizeResult`, `auditSpace()→SpaceAudit` |
| Signatures | `inspectPfx(pfx, pw)→PfxCertInfo`, `signDigital(DigitalSignOptions)→{bytes,cert}`, `verifySignatures(raw?)→SignatureVerifyInfo[]` |
| Attachments/Layers/Links | `attachments()`, `getAttachmentData(key)→bytes`, `addAttachment(name, bytes, mime?)`, `deleteAttachment(key)`, `layers()`, `setLayerVisibility(i, visible)→LayerInfo[]`, `links(page)`, `addLink(page, rect, {page}\|{uri})`, `deleteLink(page, i)` |
| Export (worker writes files) | `pageImage(page, dpi, fmt)→bytes`, `exportImages(dir, base, pages, dpi, fmt)→paths`*, `saveDocx(path)`*, `saveText(path)`*, `saveCsv(path)`*, `comparePdf(bytes, name)→CompareReport` |
| OCR | `ocrPages(pages, dpi, langs, quality, cleanup)→{words,deskewed,enhanced,oriented,info}`* (api.ts reorders its own `(pages, langs, dpi, …)` signature into this order) |
| Batch | `batchProcess(paths, outDir, BatchAction \| BatchAction[])→BatchResult`* |
| Print (main only) | `printFiles(dir, dpi, pages?, opts?)→sheets`* |

`*` = worker "special" method (engine-worker.ts) that adds Type 3 text recovery, file writing, progress events or OCR set-up on top of the engine.

Protocol values that are Portuguese words: compression levels `"nenhuma" | "leve" | "media" | "forte"`, page target `"Carta"`, image page `"imagem"`, header tokens `{data}`/`{arquivo}`, redaction overlay token `{tipo}`. Renaming them changes the contract on both sides at once (see code-quality-assessment.md).

## 4. Trust Boundaries and Validation

| Boundary | What is validated today | Gaps |
|---|---|---|
| Renderer → main file IPC | nothing (paths come from dialogs in normal flows) | any path is readable/writable; `sandbox: false` on the main window |
| Renderer → engine RPC | method name not `_*`/`constructor`, must be a function | no allowlist (TypeScript-private methods reachable), no argument validation |
| PDF content → engine | MuPDF parsing; link URIs limited to `https?:`/`mailto:` on creation and on opening | CSV export does not neutralise formula prefixes |
| Untrusted HTML → convert-to-pdf | offline session, `javascript: false`, `sandbox: true` | local `file://` subresources allowed (by design) |
| Renderer CSP | `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'` | — |
| Environment | `PAPIRO_E2E` (+ `PAPIRO_E2E_PACKAGED=1` in the installed app) loads an arbitrary module into main; `PAPIRO_OCR_MODELS` overrides the model folder | test hooks ship in production |

## 5. OS Integration

- `PapyrusPDF.exe <file.pdf>`: the first `.pdf` argument opens at start-up; a second instance forwards its argument (`second-instance` → `open-path`).
- NSIS file association: `.pdf` → "PDF Document" (role Editor, `build/file.ico`).
- `userData` (`%APPDATA%/PapyrusPDF`): `recentes.json`, `recovery/`, `ocr-cache/`. On the first run after the rename, the old `%APPDATA%/Papiro PDF` profile is copied in.
- Temporary folders: `%TEMP%/papiro-print-*` (cleaned after an hour on start-up), `%TEMP%/papiro-html2pdf-*`, `%TEMP%/papiro-e2e-perfil`.
