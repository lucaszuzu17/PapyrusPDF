// The allowed-action list: the engine worker runs the calls on the list and refuses every other one (R5, FR6.5).
// node --test test/engine-actions.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { PdfEngine } from "../src/engine/core.ts";
import { engineAt } from "../src/renderer/src/api.ts";
import {
  checkEngineCall,
  ENGINE_ACTIONS,
  EXCLUDED_ENGINE_METHODS,
  isAbsoluteFilePath,
  isEngineAction,
} from "../src/shared/engine-actions.ts";
import { translate, type UiLang } from "../src/shared/i18n.ts";
import { REWRITING_ACTIONS } from "../src/shared/signature-policy.ts";
import { clickThroughFiles, type SourceFile, sourceFiles } from "./source-files.ts";

const BYTES = new Uint8Array([1, 2, 3]);
const OUT = "C:\\out\\file";

type Proxy = ReturnType<typeof engineAt>;
/** One real call of every method in api.ts: a method added there without a call here fails the type check. */
const API_CALLS: { [K in keyof Proxy]: Parameters<Proxy[K]> } = {
  open: [BYTES, "contract"],
  needsPassword: [],
  unlock: ["secret"],
  cancelOpen: [],
  reopen: [BYTES, "contract"],
  markModified: [],
  info: [],
  save: [],
  hasSignatures: [],
  saveMode: [],
  undo: [],
  redo: [],
  render: [0, 1.25],
  pageText: [0],
  search: ["Manaus"],
  annotations: [0],
  allAnnotations: [],
  addAnnotation: [0, { kind: "Text", at: [10, 10], contents: "note" }],
  deleteAnnotation: [0, 12],
  setAnnotationContents: [0, 12, "new text"],
  applyAllRedactions: [],
  fields: [0],
  setField: [0, 12, true],
  rotatePages: [[0, 1], -90],
  deletePages: [[1]],
  reorderPages: [[1, 0]],
  insertBlankPage: [1],
  insertFromPdf: [BYTES, 1],
  extractPages: [[0]],
  split: [2],
  editText: [
    { page: 0, area: [0, 0, 9, 9], text: "new", origin: [0, 9], size: 11, color: [0, 0, 0], font: "Helvetica" },
  ],
  scannedPages: [],
  ocrPages: [[0], "por+eng", 300, "neural", true],
  cancelOcr: [],
  peekBytes: [],
  draftBytes: [],
  createField: [{ page: 0, kind: "text", name: "name", rect: [0, 0, 90, 20] }],
  deleteField: [0, 12],
  autoDetectFields: [0],
  inspectPfx: [BYTES, "secret"],
  signDigital: [{ pfxBytes: BYTES, password: "secret", visible: { page: 0, rect: [0, 0, 90, 20] } }],
  verifySignatures: [],
  setTitle: ["contract"],
  exportProtected: [
    { userPassword: "secret", permissions: { print: true, copy: false, edit: false, annotate: false }, imageOnly: 0 },
  ],
  exportUnprotected: [],
  exportCompressed: ["strong"],
  addHeaderFooter: [{ items: [{ pos: "br", text: "{p}" }], size: 10, startAt: 1 }],
  addWatermark: [{ text: "DRAFT", opacity: 0.2, angle: 45 }],
  imagesToPdf: [[BYTES], { page: "image" }, "photos"],
  insertImages: [[BYTES, BYTES], 1, { page: "A4" }],
  pageImage: [0, 150, "png"],
  exportImages: ["\\\\server\\share\\out", "contract", [0, 1], 150, "jpg"],
  saveDocx: [`${OUT}.docx`],
  saveText: [`${OUT}.txt`],
  saveCsv: [`${OUT}.csv`],
  removeWatermarks: [],
  replaceText: ["old", "new", { matchCase: true }],
  addImageToPage: [0, [0, 0, 90, 90], BYTES],
  cropPages: [[0], { top: 1, right: 1, bottom: 1, left: 1 }],
  normalizePageSizes: [[0], "A4"],
  flatten: [],
  sanitizeMetadata: [],
  setOutline: [[{ title: "One", page: 0, children: [] }]],
  comparePdf: [BYTES, "other.pdf"],
  batchProcess: [["C:\\in\\a.pdf"], "C:\\out", [{ kind: "sanitize" }, { kind: "ocr", langs: "por" }], "processed"],
  auditSpace: [],
  exportOptimized: [{ level: "medium", subsetFonts: true }],
  redactByPatterns: [{ patterns: ["cpf", "email"], isRegex: false }],
  addBatesNumbering: [{ prefix: "A", startNumber: 1, digits: 6, pos: "br" }],
  setPageLabelRules: [[{ startPage: 0, style: "r", prefix: "", startAt: 1 }]],
  clearPageLabels: [],
  commentsSummary: [],
  exportCommentsSummary: ["md"],
  saveCommentsSummary: [`${OUT}.csv`, "csv"],
  attachments: [],
  getAttachmentData: ["key"],
  addAttachment: ["notes.txt", BYTES],
  deleteAttachment: ["key"],
  layers: [],
  setLayerVisibility: [0, false],
  links: [0],
  addLink: [0, [0, 0, 90, 20], { uri: "https://example.com" }],
  deleteLink: [0, 0],
  autoOutline: [],
};

test("private, inherited and unknown names are refused (R5)", () => {
  const names = [
    "noSuchAction",
    "serialize",
    "applyPageRedactionsInner",
    "trackRewritingActions",
    "doc",
    "toString",
    "hasOwnProperty",
    "constructor",
    "__proto__",
    "",
  ];
  for (const name of names) assert.equal(checkEngineCall(name, [], "renderer"), "unknownAction", `"${name}"`);
  for (const name of [undefined, null, 1, {}, ["save"]]) {
    assert.equal(checkEngineCall(name, [], "main"), "unknownAction", "a name that is not text");
  }
  for (const name of Object.keys(EXCLUDED_ENGINE_METHODS)) {
    assert.equal(checkEngineCall(name, [], "main"), "unknownAction", `the excluded method "${name}"`);
  }
});

test("every call in api.ts is allowed, with the arguments it sends", async (t) => {
  const sent: { method: string; args: unknown[] }[] = [];
  // The renderer's proxy, over a bridge that records what would go to the main process.
  const bridge = {
    engine: async (_doc: number, method: string, ...args: unknown[]) => {
      if (method === "hasSignatures") return false;
      sent.push({ method, args });
    },
  };
  Object.defineProperty(globalThis, "window", { value: { papyrus: bridge }, configurable: true });
  t.after(() => Reflect.deleteProperty(globalThis, "window"));

  const proxy = engineAt(1) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  for (const [name, args] of Object.entries(API_CALLS)) await proxy[name](...args);

  assert.deepEqual(Object.keys(proxy).sort(), Object.keys(API_CALLS).sort(), "every method of the proxy is called");
  assert.equal(sent.length, Object.keys(API_CALLS).length - 1, "all but hasSignatures were recorded");
  for (const { method, args } of sent) {
    assert.equal(checkEngineCall(method, args, "renderer"), null, `${method} must be allowed`);
  }
  for (const name of ["hasSignatures", "dispose"]) assert.equal(checkEngineCall(name, [], "renderer"), null, name);
});

test("every engine action the click-through tests and the main process ask for is on the list", () => {
  const asked = (sources: SourceFile[], call: RegExp) => [
    ...new Set(sources.flatMap(({ text }) => [...text.matchAll(call)].map((match) => match[1]))),
  ];
  const mainFiles = sourceFiles("src/main");
  assert.ok(
    mainFiles.some(({ path }) => path === "src/main/index.ts"),
    "the main process files were found",
  );
  const clickThrough = asked(clickThroughFiles(), /\b(?:engine|callEngine)\(\s*"(\w+)"/g);
  const main = asked(mainFiles, /\bcallEngine\(\s*"(\w+)"/g);
  for (const name of ["info", "pageText", "unlock", "dispose"]) assert.ok(clickThrough.includes(name), name);
  assert.deepEqual(main.sort(), ["info", "printFiles", "writeRecoveryDraft"]);
  for (const name of [...clickThrough, ...main]) assert.ok(isEngineAction(name), `"${name}" must be on the list`);

  assert.equal(checkEngineCall("open", [BYTES, "copy"], "main"), null);
  assert.equal(checkEngineCall("printFiles", ["C:\\tmp\\print", 200, undefined], "main"), null, "all pages");
  const printOptions = { forceImage: false, autoRotate: false, includeAnnots: true, grayscale: false };
  assert.equal(checkEngineCall("printFiles", ["C:\\tmp\\print", 300, [0, 1], printOptions], "main"), null);
  assert.equal(checkEngineCall("writeRecoveryDraft", ["C:\\tmp\\draft.tmp", 25_000_000], "main"), null);
});

test("every listed engine action exists on the engine, and every rewriting action is listed", () => {
  const engine = new PdfEngine() as unknown as Record<string, unknown>;
  const workerOnly = [
    "dispose",
    "scannedPages",
    "ocrPages",
    "cancelOcr",
    "exportImages",
    "saveDocx",
    "saveText",
    "saveCsv",
    "saveCommentsSummary",
    "batchProcess",
    "printFiles",
    "writeRecoveryDraft",
  ];
  const missing = Object.keys(ENGINE_ACTIONS).filter((name) => typeof engine[name] !== "function");
  assert.deepEqual(missing.sort(), workerOnly.sort());
  assert.ok(REWRITING_ACTIONS.length > 0);
  for (const name of REWRITING_ACTIONS) assert.ok(isEngineAction(name), `${name} must be on the list`);
});

test("pages and images may be inserted at the end, which is position -1", () => {
  // Merging files and dropping images on an open document both ask for -1.
  for (const at of [-1, 0, 3]) {
    assert.equal(checkEngineCall("insertFromPdf", [BYTES, at], "renderer"), null, `insertFromPdf at ${at}`);
    assert.equal(
      checkEngineCall("insertImages", [[BYTES], at, { page: "A4" }], "renderer"),
      null,
      `insertImages at ${at}`,
    );
  }
  for (const at of [-2, 0.5, Number.NaN, "-1", undefined]) {
    assert.equal(checkEngineCall("insertFromPdf", [BYTES, at], "renderer"), "badArguments", `insertFromPdf at ${at}`);
    assert.equal(checkEngineCall("insertImages", [[BYTES], at], "renderer"), "badArguments", `insertImages at ${at}`);
  }
});

test("wrong, missing and extra arguments are refused", () => {
  const bad: [string, unknown][] = [
    ["pageText", [-1]],
    ["pageText", [0.5]],
    ["pageText", [Number.NaN]],
    ["pageText", ["0"]],
    ["pageText", []],
    ["info", ["extra"]],
    ["info", "not a list"],
    ["info", undefined],
    ["peekBytes", ["encrypt=none"]],
    ["open", ["C:\\a.pdf", "a"]],
    ["open", [[1, 2, 3], "a"]],
    ["render", [0, Number.POSITIVE_INFINITY]],
    ["render", [0, 0]],
    ["render", [0, 33]],
    ["pageImage", [0, 1201, "png"]],
    ["exportImages", ["C:\\out", "doc", [0], 1201, "png"]],
    ["ocrPages", [[0], 1201, "por", "neural", true]],
    ["exportProtected", [{ permissions: { print: true, copy: true, edit: true, annotate: true }, imageOnly: -1 }]],
    ["exportProtected", [{ permissions: { print: true, copy: true, edit: true, annotate: true }, imageOnly: 601 }]],
    ["deletePages", [[0, -1]]],
    ["deletePages", [0]],
    ["split", [0]],
    ["exportCompressed", ["extreme"]],
    ["exportCompressed", ["toString"]],
    ["addAnnotation", [0, { kind: "Widget" }, ""]],
    ["addAnnotation", [0, null, ""]],
    ["addLink", [0, [0, 0, 9], { page: 1 }]],
    ["addLink", [0, [0, 0, 9, 9], {}]],
    ["editText", [{ page: 0, text: "no area" }]],
    ["createField", [{ page: 0, kind: "button", name: "x", rect: [0, 0, 1, 1] }]],
    ["exportProtected", [{ permissions: {} }]],
    ["redactByPatterns", [{ patterns: ["iban"] }]],
    ["batchProcess", [["C:\\a.pdf"], "C:\\out", { kind: "upload" }]],
    ["batchProcess", [["a.pdf"], "C:\\out", []]],
  ];
  for (const [method, args] of bad) {
    assert.equal(checkEngineCall(method, args, "renderer"), "badArguments", `${method} ${JSON.stringify(args)}`);
  }
});

test("files are written only to full paths, never to relative ones or devices", () => {
  for (const path of ["out.docx", "..\\out.docx", "C:out.docx", "\\out.docx", "\\\\.\\C:", "", "C:\\a\0.docx", 7]) {
    assert.equal(isAbsoluteFilePath(path), false, JSON.stringify(path));
    assert.equal(checkEngineCall("saveDocx", [path], "renderer"), "badArguments", JSON.stringify(path));
  }
  for (const path of ["C:\\out\\a.docx", "\\\\server\\share\\a.docx"]) {
    assert.equal(checkEngineCall("saveDocx", [path], "renderer"), null, path);
  }
  for (const base of ["..\\a", "sub/a", "", "a\0"]) {
    const args = ["C:\\out", base, [0], 150, "png"];
    assert.equal(
      checkEngineCall("exportImages", args, "renderer"),
      "badArguments",
      `file name ${JSON.stringify(base)}`,
    );
  }
});

test("main-only actions are refused for the renderer, and every refusal has a message in pt, en and es", () => {
  const args = ["C:\\tmp\\print", 200, [0]];
  assert.equal(checkEngineCall("printFiles", args, "renderer"), "mainOnly");
  assert.equal(checkEngineCall("printFiles", args, "main"), null);
  assert.equal(checkEngineCall("printFiles", ["print", 200, [0]], "main"), "badArguments", "main is checked too");
  const mainOnly = Object.entries(ENGINE_ACTIONS).filter(([, entry]) => entry.caller === "main");
  assert.deepEqual(mainOnly.map(([name]) => name).sort(), ["printFiles", "writeRecoveryDraft"]);
  assert.equal(checkEngineCall("writeRecoveryDraft", ["C:\\tmp\\draft.tmp", 25_000_000], "renderer"), "mainOnly");
  assert.equal(checkEngineCall("writeRecoveryDraft", ["draft.tmp", 25_000_000], "main"), "badArguments");
  assert.equal(checkEngineCall("printFiles", ["C:\\tmp\\print", 1201, [0]], "main"), "badArguments");
  assert.equal(checkEngineCall("cancelOcr", [], "renderer"), null);
  assert.equal(checkEngineCall("render", [0, 12], "renderer"), null);
  assert.equal(checkEngineCall("pageImage", [0, 600, "png"], "renderer"), null);
  assert.equal(
    checkEngineCall(
      "exportProtected",
      [{ permissions: { print: true, copy: true, edit: true, annotate: true }, imageOnly: 300 }],
      "renderer",
    ),
    null,
  );

  const keys = ["main.engineUnknownAction", "main.engineMainOnly", "main.engineBadArguments"] as const;
  for (const key of keys) {
    const texts = (["pt", "en", "es"] as UiLang[]).map((lang) => translate(lang, key));
    assert.equal(new Set(texts).size, 3, `${key} is translated`);
  }
});
