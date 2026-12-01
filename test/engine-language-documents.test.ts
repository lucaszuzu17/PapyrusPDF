// The text the engine writes into documents follows the app's language (R10, FR6.10).
// node --test test/engine-language-documents.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { mupdf, PdfEngine } from "../src/engine/core.ts";
import type { SmartRedactResult } from "../src/engine/types.ts";
import { markdownToHtml } from "../src/main/markdown.ts";
import { formatDateTime, translate } from "../src/shared/i18n.ts";
import { call, LANGS, openTab, sealLines, signRequest, textOf, today, withFolder } from "./engine-language-helpers.ts";
import { sample } from "./fixtures.ts";

// ---------- the rest of the text written into documents ----------

test("the page separator of the CSV export is in the app's language", async () => {
  const expected = { pt: "Página", en: "Page", es: "Página" };
  await withFolder(async (folder) => {
    for (const lang of LANGS) {
      const path = join(folder, `${lang}.csv`);
      await call(lang, await openTab(lang, sample(2)), "saveCsv", path);
      const lines = readFileSync(path, "utf8").slice(1).split("\r\n"); // the file starts with a byte order mark
      assert.deepEqual(
        lines.filter((line) => line.includes("---")),
        [1, 2].map((n) => `'--- ${expected[lang]} ${n} ---`),
        lang,
      );
    }
  });
});

test("redaction type names are in the app's language, also through {type} and {tipo}", async () => {
  const expected = {
    pt: { "E-mail": 1, Telefone: 1, Cartão: 1, Personalizado: 1 },
    en: { Email: 1, Phone: 1, Card: 1, Custom: 1 },
    es: { Correo: 1, Teléfono: 1, Tarjeta: 1, Personalizado: 1 },
  };
  const items = [
    { pos: "tl", text: "ana@example.com" },
    { pos: "tr", text: "(92) 99999-1234" },
    { pos: "bl", text: "4111 1111 1111 1111" },
    { pos: "br", text: "Codename" },
  ];
  for (const lang of LANGS) {
    const doc = await openTab(lang, sample(1));
    await call(lang, doc, "addHeaderFooter", { items });
    const request = { patterns: ["email", "phone", "card"], customQuery: "codename", overlayText: "[{type}/{tipo}]" };
    const result = (await call(lang, doc, "redactByPatterns", request)) as SmartRedactResult;
    assert.deepEqual(result.byLabel, expected[lang], lang);
    const marks = (await call(lang, doc, "annotations", 0)) as { contents: string }[];
    assert.deepEqual(
      marks.map((a) => a.contents).sort(),
      Object.keys(expected[lang])
        .map((name) => `[${name}/${name}]`)
        .sort(),
      lang,
    );
  }
});

test("{data} follows the app's language, and the placeholders keep their names", async () => {
  for (const lang of LANGS) {
    const doc = await openTab(lang, sample(1));
    for (const [pos, words] of [
      ["tc", "{arquivo} / {data} / {p}"],
      ["bc", "{file} / {date} / {p}"],
    ]) {
      await call(lang, doc, "addHeaderFooter", { items: [{ pos, text: words }] });
      const text = textOf((await call(lang, doc, "peekBytes")) as Uint8Array);
      assert.equal(text.split(`contract / ${today(lang)} / 1`).length - 1, pos === "tc" ? 1 : 2, `${lang}: ${text}`);
    }
  }
});

test("a placeholder inside the document's name, or in other letters, stays as it is written", async () => {
  const name = "A {data} {date} {file} {arquivo} {p} B";
  for (const words of ["[{arquivo}]", "[{file}]"]) {
    const doc = await openTab("en", sample(1), name);
    await call("en", doc, "addHeaderFooter", { items: [{ pos: "tc", text: words }] });
    const text = textOf((await call("en", doc, "peekBytes")) as Uint8Array);
    assert.ok(text.includes(`[${name}]`), text);
  }
  const doc = await openTab("en", sample(1));
  await call("en", doc, "addHeaderFooter", { items: [{ pos: "tc", text: "{Date} {FILE} {Data} {dates}" }] });
  const text = textOf((await call("en", doc, "peekBytes")) as Uint8Array);
  assert.ok(text.includes("{Date} {FILE} {Data} {dates}"), text);
});

/** One page with a check box, a line to fill in, and a layer with no name. */
function formWithLayer(): Uint8Array {
  const doc = new mupdf.PDFDocument();
  const font = doc.newDictionary();
  font.put("Type", doc.newName("Font"));
  font.put("Subtype", doc.newName("Type1"));
  font.put("BaseFont", doc.newName("Helvetica"));
  const fonts = doc.newDictionary();
  fonts.put("F1", doc.addObject(font));
  const resources = doc.newDictionary();
  resources.put("Font", fonts);
  const content =
    "BT /F1 12 Tf 1 0 0 1 50 700 Tm ([ ]) Tj ET BT /F1 12 Tf 1 0 0 1 50 600 Tm (__________________) Tj ET";
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, resources, content));

  const layer = doc.newDictionary();
  layer.put("Type", doc.newName("OCG"));
  const layerRef = doc.addObject(layer);
  const layers = doc.newArray();
  layers.push(layerRef);
  const shown = doc.newArray();
  shown.push(layerRef);
  const config = doc.newDictionary();
  config.put("ON", shown);
  config.put("Order", doc.newArray());
  const properties = doc.newDictionary();
  properties.put("OCGs", layers);
  properties.put("D", config);
  doc.getTrailer().get("Root").resolve().put("OCProperties", properties);
  const bytes = new Uint8Array(doc.saveToBuffer("compress").asUint8Array());
  doc.destroy();
  return bytes;
}

test("default names are in the app's language", async () => {
  const expected = {
    pt: {
      fields: ["Campo_2", "Opcao_1"],
      layer: "Camada 1",
      untitled: "(sem título)",
      attachment: "anexo.bin",
      compare: ["Documento atual", "Outro PDF"],
      images: "Imagens",
    },
    en: {
      fields: ["Field_2", "Option_1"],
      layer: "Layer 1",
      untitled: "(untitled)",
      attachment: "attachment.bin",
      compare: ["Current document", "Other PDF"],
      images: "Images",
    },
    es: {
      fields: ["Campo_2", "Opcion_1"],
      layer: "Capa 1",
      untitled: "(sin título)",
      attachment: "adjunto.bin",
      compare: ["Documento actual", "Otro PDF"],
      images: "Imágenes",
    },
  };
  const source = formWithLayer();
  for (const lang of LANGS) {
    const want = expected[lang];
    const doc = await openTab(lang, source, "");
    const ask = <T>(method: string, ...args: unknown[]) => call(lang, doc, method, ...args) as Promise<T>;

    await ask("autoDetectFields", 0);
    const fields = await ask<{ name: string }[]>("fields", 0);
    assert.deepEqual(fields.map((f) => f.name).sort(), want.fields, lang);
    const [layer] = await ask<{ name: string }[]>("layers");
    assert.equal(layer.name, want.layer, lang);
    const info = await ask<{ outline: { title: string }[] }>("setOutline", [{ title: "", page: 0, children: [] }]);
    assert.equal(info.outline[0].title, want.untitled, lang);
    await ask("addAttachment", " ", new Uint8Array([1]));
    const [attachment] = await ask<{ filename: string }[]>("attachments");
    assert.equal(attachment.filename, want.attachment, lang);
    const report = await ask<{ nameA: string; nameB: string }>("comparePdf", source);
    assert.deepEqual([report.nameA, report.nameB], want.compare, lang);
    const png = await ask<Uint8Array>("pageImage", 0, 20, "png");
    const images = await ask<{ title: string }>("imagesToPdf", [png]);
    assert.equal(images.title, want.images, lang);
  }
});

test("a date with a narrow no-break space is written with a plain space, never as ?", (t) => {
  const [narrow, noBreak] = [String.fromCodePoint(0x202f), String.fromCodePoint(0xa0)];
  t.mock.method(Date.prototype, "toLocaleString", () => `11/30/2026, 1:23:45${narrow}PM`);
  t.mock.method(Date.prototype, "toLocaleDateString", () => `Nov${narrow}30,${noBreak}2026`);
  const e = new PdfEngine({ lang: "en" });
  try {
    e.open(sample(1), "contract");
    const signed = e.signDigital({ ...signRequest, visible: { page: 0, rect: [60, 600, 300, 680] } });
    assert.equal(sealLines(signed.bytes)[2], "Date: 11/30/2026, 1:23:45 PM");
    const summary = textOf(e.exportCommentsSummary("pdf"));
    assert.ok(summary.includes("Total: 0 annotation(s) · Nov 30, 2026"), summary);
    e.addHeaderFooter({ items: [{ pos: "tc", text: "{data}" }] });
    const text = textOf(e.peekBytes());
    assert.ok(text.includes("Nov 30, 2026"), text);
    assert.ok(!text.includes("?"), text);
  } finally {
    e.close();
  }
});

test("the seal's fixed words have only characters its font can show", () => {
  for (const lang of LANGS) {
    for (const key of ["engine.sealTitle", "engine.sealDate", "engine.sealReason", "engine.sealLocation"] as const) {
      assert.match(translate(lang, key), /^[\x20-\x7e\xa0-\xff]+$/, `${key} in ${lang}`);
    }
    assert.match(formatDateTime(new Date(), lang), /^[\x20-\x7e\xa0-\xff]+$/, `today's date and time in ${lang}`);
  }
});

// ---------- Markdown to PDF ----------

test("a converted Markdown page states the app's language, which names it when it has no title", () => {
  const expected = { pt: ["pt-BR", "Documento"], en: ["en-US", "Document"], es: ["es-ES", "Documento"] };
  for (const lang of LANGS) {
    const [tag, title] = expected[lang];
    const html = markdownToHtml("# Heading", undefined, lang);
    assert.ok(html.startsWith(`<!doctype html><html lang="${tag}">`), lang);
    assert.ok(html.includes(`<title>${title}</title>`), lang);
    assert.ok(
      markdownToHtml("text", "Notes <1>", lang).includes("<title>Notes &lt;1&gt;</title>"),
      "a given title stays",
    );
  }
  assert.ok(markdownToHtml("text").includes('<html lang="pt-BR">'), "Portuguese unless told otherwise");
  assert.ok(markdownToHtml("text", "").includes("<title></title>"), "an empty title stays empty, as before");
});
