// Engine messages, and the text the engine writes into documents, follow the app's language (R10, FR6.10).
// node --test test/engine-language.test.ts
// The calls go through the real engine worker, with the message the main process sends it.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PdfEngine } from "../src/engine/core.ts";
import type { BatchResult, SignatureVerifyInfo } from "../src/engine/types.ts";
import type { UiLang } from "../src/shared/i18n.ts";
import {
  call,
  LANGS,
  nextDoc,
  NO_PERMISSIONS,
  openTab,
  pfx,
  PFX_PASSWORD,
  protectedPdf,
  sealLines,
  signRequest,
  textOf,
  today,
  withFolder,
} from "./engine-language-helpers.ts";
import { sample } from "./fixtures.ts";
import { sourceFiles } from "./source-files.ts";

// ---------- the bug (R10): written first ----------

test("R10 regression: a wrong password is reported in the app's language", async () => {
  const expected = { pt: "Senha incorreta.", en: "Incorrect password.", es: "Contraseña incorrecta." };
  const locked = protectedPdf();
  for (const lang of LANGS) {
    const doc = await openTab(lang, locked);
    await assert.rejects(call(lang, doc, "unlock", "wrong"), { message: expected[lang] }, lang);
    const opened = (await call(lang, doc, "unlock", "right")) as { pageCount: number };
    assert.equal(opened.pageCount, 1, "the right password still opens it");
  }
});

test("R10 regression: the label of a recipient's copy is in the app's language", async () => {
  const expected = {
    pt: { mark: "Cópia de João Silva", line: `Cópia exclusiva de João Silva — ${today("pt")} — não redistribuir` },
    en: { mark: "Copy for João Silva", line: `Exclusive copy for João Silva — ${today("en")} — do not redistribute` },
    es: { mark: "Copia de João Silva", line: `Copia exclusiva de João Silva — ${today("es")} — no redistribuir` },
  };
  for (const lang of LANGS) {
    const doc = await openTab(lang, sample(1));
    const request = { recipient: "João Silva", permissions: NO_PERMISSIONS };
    const text = textOf((await call(lang, doc, "exportProtected", request)) as Uint8Array);
    assert.ok(text.includes(expected[lang].mark), `${lang}: watermark in "${text}"`);
    assert.ok(text.includes(expected[lang].line), `${lang}: footer in "${text}"`);
  }
});

test("R10 regression: the comment summary is in the app's language, dates included", async () => {
  const expected = {
    pt: {
      md: ["# Resumo de comentários — contract", `Total: 1 anotação(ões) · Gerado em ${today("pt")}`, "## Página 1"],
      kind: "Nota",
      columns: "Página;Tipo;Autor;Trecho marcado;Comentário",
      pdf: ["Resumo de comentários — contract", `Total: 1 anotação(ões) · ${today("pt")}`, "Página 1"],
    },
    en: {
      md: ["# Comment summary — contract", `Total: 1 annotation(s) · Generated on ${today("en")}`, "## Page 1"],
      kind: "Note",
      columns: "Page;Type;Author;Marked text;Comment",
      pdf: ["Comment summary — contract", `Total: 1 annotation(s) · ${today("en")}`, "Page 1"],
    },
    es: {
      md: ["# Resumen de comentarios — contract", `Total: 1 anotación(es) · Generado el ${today("es")}`, "## Página 1"],
      kind: "Nota",
      columns: "Página;Tipo;Autor;Texto marcado;Comentario",
      pdf: ["Resumen de comentarios — contract", `Total: 1 anotación(es) · ${today("es")}`, "Página 1"],
    },
  };
  for (const lang of LANGS) {
    const want = expected[lang];
    const doc = await openTab(lang, sample(1));
    await call(lang, doc, "addAnnotation", 0, { kind: "Text", at: [100, 120], contents: "Check this" }, "Ana");
    const summary = async (format: string) =>
      (await call(lang, doc, "exportCommentsSummary", format)) as Uint8Array<ArrayBuffer>;

    const md = new TextDecoder().decode(await summary("md"));
    for (const line of [...want.md, `- **${want.kind} · Ana**`]) {
      assert.ok(md.split("\r\n").includes(line), `${lang}: "${line}" in the Markdown summary:\n${md}`);
    }
    const csv = new TextDecoder().decode(await summary("csv")).split("\r\n");
    assert.deepEqual(csv.slice(0, 2), [want.columns, `1;${want.kind};Ana;;Check this`], lang);
    const pdf = textOf(await summary("pdf"));
    for (const line of [...want.pdf, `• ${want.kind} · Ana`]) {
      assert.ok(pdf.split("\n").includes(line), `${lang}: "${line}" in the PDF summary:\n${pdf}`);
    }
  }
});

test("R10 regression: the signature seal is in the app's language", async () => {
  const expected = {
    pt: ["ASSINADO DIGITALMENTE", "Maria Silva", /^Data: \d{2}\/\d{2}\/\d{4}/, "Motivo: Approval", "Local: Manaus"],
    en: ["DIGITALLY SIGNED", "Maria Silva", /^Date: \d+\/\d+\/\d{4}.*[AP]M$/, "Reason: Approval", "Location: Manaus"],
    es: ["FIRMADO DIGITALMENTE", "Maria Silva", /^Fecha: \d+\/\d+\/\d{4}/, "Motivo: Approval", "Lugar: Manaus"],
  };
  for (const lang of LANGS) {
    const doc = await openTab(lang, sample(1));
    const signed = (await call(lang, doc, "signDigital", signRequest)) as { bytes: Uint8Array };
    const lines = sealLines(signed.bytes);
    assert.equal(lines.length, expected[lang].length, lang);
    for (const [i, want] of expected[lang].entries()) {
      if (typeof want === "string") assert.equal(lines[i], want, lang);
      else assert.match(lines[i], want, lang);
    }
  }
});

/** Errors only a developer can cause: they stay in English. */
const DEVELOPER_ERRORS = ["Unknown rewriting action", "Missing engine action"];

/** Error texts, verification notes and date locales written straight into the code, each with its file and line. */
function fixedTexts(source: string, file: string): string[] {
  const found: string[] = [];
  const fixed =
    /new Error\(\s*["'`]([^"'`]*)|new Error\(\s*([A-Z][A-Z_]+)\)|\bnote = ["'`]([^"'`]+)|toLocale(?:Date|Time)?String\(/g;
  for (const m of source.matchAll(fixed)) {
    const text = m[1] ?? m[2] ?? m[3] ?? m[0];
    if (DEVELOPER_ERRORS.some((known) => text.startsWith(known))) continue;
    found.push(`${file}:${source.slice(0, m.index).split("\n").length} ${text}`);
  }
  return found;
}

test("R10 regression: no engine or worker error carries a fixed text, and no date a fixed language", () => {
  const engine = sourceFiles("src/engine");
  assert.ok(
    engine.some(({ path }) => path === "src/engine/core.ts"),
    "the engine files were found",
  );
  const worker = sourceFiles("src/main").filter(({ path }) => path === "src/main/engine-worker.ts");
  assert.equal(worker.length, 1, "the engine worker was found");
  assert.deepEqual(
    [...engine, ...worker].flatMap(({ path, text }) => fixedTexts(text, path)),
    [],
  );
  // The check notices what it looks for.
  assert.deepEqual(fixedTexts('throw new Error(\n  "Senha incorreta.");', "a.ts"), ["a.ts:1 Senha incorreta."]);
  assert.deepEqual(fixedTexts('note = `Erro`;\nd.toLocaleDateString("pt-BR")', "a.ts"), [
    "a.ts:1 Erro",
    "a.ts:2 toLocaleDateString(",
  ]);
  assert.deepEqual(fixedTexts("throw new Error(SAVE_FAILED);", "a.ts"), ["a.ts:1 SAVE_FAILED"]);
  assert.deepEqual(fixedTexts('throw new Error(t("engine.x")); new Error("Missing engine action: a")', "a.ts"), []);
});

// ---------- the rest of the messages ----------

test("a change of language applies to the next action on an open document, and leaves written text alone", async () => {
  const doc = await openTab("pt", sample(1));
  const refusal = {
    pt: "Não é possível excluir todas as páginas.",
    en: "You cannot delete all the pages.",
    es: "No es posible eliminar todas las páginas.",
  };
  for (const lang of [...LANGS, "pt" as const]) {
    await assert.rejects(call(lang, doc, "deletePages", [0]), { message: refusal[lang] }, lang);
  }
  await call("pt", doc, "createField", { page: 0, kind: "combobox", name: "", rect: [10, 10, 90, 30] });
  await call("en", doc, "createField", { page: 0, kind: "combobox", name: "", rect: [10, 40, 90, 60] });
  const fields = (await call("es", doc, "fields", 0)) as { options: string[] }[];
  assert.deepEqual(
    fields.map((f) => f.options),
    [
      ["Opção 1", "Opção 2"],
      ["Option 1", "Option 2"],
    ],
  );
});

test("an unknown or missing language falls back to Portuguese", async () => {
  for (const lang of ["fr", "", "toString", "EN", null, undefined, 7, { lang: "en" }]) {
    const doc = await openTab(lang, sample(1));
    await assert.rejects(call(lang, doc, "deletePages", [0]), /todas as páginas/, JSON.stringify(lang));
  }
  const e = new PdfEngine();
  assert.equal(e.language(), "pt", "an engine made without a language");
  assert.throws(() => e.info(), { message: "Nenhum documento aberto." });
});

test("messages about files, certificates, OCR and patterns are in the app's language", async () => {
  const junk = new TextEncoder().encode("not a PDF");
  const locked = protectedPdf();
  const refusals: [string, unknown[], Record<UiLang, string>][] = [
    [
      "insertFromPdf",
      [locked, -1],
      {
        pt: "O arquivo inserido é protegido por senha. Abra-o e remova a proteção antes.",
        en: "The inserted file is password-protected. Open it and remove the protection first.",
        es: "El archivo insertado está protegido con contraseña. Ábralo y quite la protección antes.",
      },
    ],
    [
      "comparePdf",
      [junk, "other"],
      {
        pt: "O arquivo escolhido para comparação não é um PDF válido.",
        en: "The file chosen for comparison is not a valid PDF.",
        es: "El archivo elegido para comparar no es un PDF válido.",
      },
    ],
    [
      "inspectPfx",
      [pfx, "wrong"],
      {
        pt: "Senha do certificado incorreta ou arquivo .pfx/.p12 inválido.",
        en: "Incorrect certificate password, or invalid .pfx/.p12 file.",
        es: "Contraseña del certificado incorrecta o archivo .pfx/.p12 no válido.",
      },
    ],
    [
      "ocrPages",
      [[0], 300, "klingon"],
      {
        pt: "Idioma de OCR não disponível: klingon",
        en: "OCR language not available: klingon",
        es: "Idioma de OCR no disponible: klingon",
      },
    ],
    [
      "redactByPatterns",
      [{ patterns: [], customQuery: "(", isRegex: true }],
      {
        pt: "Expressão regular inválida: (",
        en: "Invalid regular expression: (",
        es: "Expresión regular no válida: (",
      },
    ],
    [
      "getAttachmentData",
      ["{key}.bin"],
      {
        pt: "Anexo não encontrado: {key}.bin",
        en: "Attachment not found: {key}.bin",
        es: "Adjunto no encontrado: {key}.bin",
      },
    ],
  ];
  for (const lang of LANGS) {
    const doc = await openTab(lang, sample(1));
    for (const [method, args, messages] of refusals) {
      await assert.rejects(call(lang, doc, method, ...args), { message: messages[lang] }, `${method} in ${lang}`);
    }
  }
});

test("a save that cannot be appended to a signed PDF says so in the app's language", () => {
  const signer = new PdfEngine();
  signer.open(sample(1), "to-sign");
  const { bytes } = signer.signDigital({ pfxBytes: pfx, password: PFX_PASSWORD });
  signer.close();
  const expected = { pt: /nada foi salvo/, en: /nothing was saved/, es: /no se guardó nada/ };
  for (const lang of LANGS) {
    const e = new PdfEngine({ lang });
    e.open(bytes, "signed");
    assert.equal(e.saveMode(), "incremental");
    e.peekBytes = () => {
      throw new Error("cannot append");
    };
    assert.throws(() => e.save(), expected[lang], lang);
    assert.equal(e.saveMode(), "rewrite", "the next save rewrites the file");
    e.close();
  }
});

test("the notes of a signature check are in the app's language", async () => {
  const expected = {
    pt: [/^Integridade criptográfica válida/, /^O documento foi alterado após a assinatura/],
    en: [/^Cryptographic integrity is valid/, /^The document was changed after it was signed/],
    es: [/^Integridad criptográfica válida/, /^El documento se modificó después de la firma/],
  };
  const doc = await openTab("en", sample(1));
  const { bytes } = (await call("en", doc, "signDigital", signRequest)) as { bytes: Uint8Array };
  const changed = new Uint8Array(bytes);
  changed[12] ^= 1; // in the comment after the header: covered by the signature, read by nobody else
  for (const lang of LANGS) {
    for (const [i, file] of [bytes, changed].entries()) {
      const [check] = (await call(lang, doc, "verifySignatures", file)) as SignatureVerifyInfo[];
      assert.match(check.note, expected[lang][i], lang);
    }
  }
});

test("a batch reports and writes in the app's language", async () => {
  const expected = {
    pt: "Arquivo protegido por senha.",
    en: "Password-protected file.",
    es: "Archivo protegido con contraseña.",
  };
  await withFolder(async (folder) => {
    const [locked, plain] = [join(folder, "locked.pdf"), join(folder, "plain.pdf")];
    writeFileSync(locked, protectedPdf());
    writeFileSync(plain, sample(1));
    for (const lang of LANGS) {
      const out = join(folder, lang);
      mkdirSync(out);
      const numbering = { kind: "number", pos: "bc", fmt: "{data} - {p}" };
      const result = (await call(lang, nextDoc(), "batchProcess", [locked, plain], out, numbering)) as BatchResult;
      assert.deepEqual(result.failed, [{ file: "locked.pdf", error: expected[lang] }], lang);
      assert.equal(result.processed, 1, lang);
      const text = textOf(new Uint8Array(readFileSync(join(out, "plain.pdf"))));
      assert.ok(text.includes(`${today(lang)} - 1`), `${lang}: ${text}`);
    }
  });
});
