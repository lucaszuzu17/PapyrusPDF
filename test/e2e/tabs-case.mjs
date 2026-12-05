import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { log, OUT, sleep } from "./driver.mjs";

// ---------- version 0.4: tabs, two pages, full screen, convert, original font and OCR ----------
export async function tabsCase({
  win,
  callEngine,
  hooks,
  wc,
  js,
  engine,
  waitFor,
  expect,
  shot,
  click,
  key,
  rectOf,
  button,
  idle,
  rendered,
}) {
  const tmp = join(OUT, "tabs");
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const tab = (name) => button(name, ".ribbon-tabs");
  const cmd = (name) => button(name, ".ribbon-body");
  const fixture = (n) => resolve("test/fixtures", n);
  const tabs = () =>
    js(
      `[...document.querySelectorAll(".doctab")].map((t) => t.querySelector(".dt-name").textContent.replace(/^•/, ""))`,
    );
  const activeTab = () => js(`(document.querySelector(".doctab.on .dt-name")?.textContent ?? "").replace(/^•/, "")`);
  const settle = async () => {
    await sleep(250);
    await idle();
    await sleep(150);
  };
  const openViaDialog = async (path) => {
    hooks.open.push([path]);
    await key("O", ["control"]);
    await settle();
  };
  const toast = () => js(`document.querySelector(".toast")?.textContent ?? ""`);
  const clickSel = async (sel) => {
    const r = await rectOf(sel);
    if (!r) throw new Error(`not found: ${sel}`);
    await click(r.x + r.w / 2, r.y + r.h / 2);
  };
  const goPage = (n) =>
    js(
      `(() => { const i = document.querySelector(".pgnum"); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "${n}"); i.dispatchEvent(new Event("input", { bubbles: true })); i.form.requestSubmit(); })()`,
    );

  // --- tabs: opening another PDF does not close the first ---
  expect((await tabs()).length === 1, "starts with one tab");
  await openViaDialog(fixture("form.pdf"));
  expect(JSON.stringify(await tabs()) === JSON.stringify(["sample.pdf", "form.pdf"]), `two tabs (${await tabs()})`);
  expect((await activeTab()) === "form.pdf" && (await engine("info")).pageCount === 1, "the new tab is in front");
  // the first tab keeps the page it was at
  await button("sample.pdf", ".tabbar");
  await waitFor(`document.querySelectorAll(".page").length === 3`, "sample back in front");
  await goPage(3);
  await sleep(500);
  await key("Tab", ["control"]);
  await waitFor(`document.querySelectorAll(".page").length === 1`, "Ctrl+Tab went to the form");
  await key("Tab", ["control"]);
  await waitFor(`document.querySelectorAll(".page").length === 3`, "Ctrl+Tab went back to the sample");
  await sleep(400);
  expect((await js(`document.querySelector(".pgnum").value`)) === "3", "the tab came back at page 3, where it was");
  // opening again a file that is already open only switches tabs
  await openViaDialog(fixture("form.pdf"));
  expect(
    (await tabs()).length === 2 && (await activeTab()) === "form.pdf",
    "a file already open makes no repeated tab",
  );
  // closing a changed tab asks for confirmation
  await tab("Organizar");
  await cmd("Girar →");
  await settle();
  expect(await js(`!!document.querySelector(".doctab.on .dt-dot")`), "a changed tab shows the dot");
  await key("W", ["control"]);
  await waitFor(
    `document.querySelector(".modal h2")?.textContent === "Alterações não salvas"`,
    "confirmation when closing a changed tab",
  );
  await button("Fechar sem salvar", ".modal");
  await settle();
  expect(JSON.stringify(await tabs()) === JSON.stringify(["sample.pdf"]), "tab closed; the other one stays");
  expect((await engine("info")).pageCount === 3, "the engine went back to the sample");

  // --- two pages ---
  await openViaDialog(fixture("scanned.pdf"));
  await button("sample.pdf", ".tabbar");
  await waitFor(`document.querySelectorAll(".page").length === 3`, "sample back in front");
  await clickSel('.status button[title="Duas páginas"]');
  await waitFor(`document.querySelectorAll(".spread").length === 2`, "pages in pairs");
  const p0 = await rectOf('.page[data-page="0"]'),
    p1 = await rectOf('.page[data-page="1"]');
  expect(Math.abs(p0.y - p1.y) < 2 && p1.x > p0.x + p0.w, "pages 1 and 2 side by side");
  await goPage(1);
  await key("0", ["control"]);
  await rendered(0);
  await rendered(1);
  await sleep(600);
  await shot("10-tabs-two-pages");
  expect((await js(`localStorage.getItem("papyrus.layout")`)) === "double", "the choice is kept");

  // --- full screen ---
  await key("F11");
  await waitFor(
    `!document.querySelector(".ribbon") && !!document.querySelector(".fs-exit")`,
    "full screen with no bars",
  );
  await sleep(800);
  expect(win.isFullScreen(), "window in full screen");
  expect(await js(`document.querySelector(".pgnum") === null`), "full screen without the page number");
  // The last pair cannot reach the top of a screen taller than what is left to scroll, so the target is
  // the pair's own position or the end of the document, whichever comes first.
  const scroll = () =>
    js(
      `(() => { const v = document.querySelector(".viewer"), p = document.querySelector('.page[data-page="2"]'); return { at: v.scrollTop, target: Math.min(p.offsetTop - 16, v.scrollHeight - v.clientHeight) }; })()`,
    );
  const before = await scroll();
  // On a tall screen little is left to scroll (91 px on a 1440-pixel one), so only a clear step is required.
  expect(before.target - before.at > 20, `the next pair starts out of place (${JSON.stringify(before)})`);
  await key("Right");
  await sleep(500);
  const after = await scroll();
  expect(Math.abs(after.at - after.target) <= 2, `the right arrow goes on to the next pair (${JSON.stringify(after)})`);
  await shot("11-full-screen");
  await key("Escape");
  await waitFor(`!!document.querySelector(".ribbon")`, "Esc leaves full screen");
  await sleep(800);
  expect(!win.isFullScreen(), "the window left full screen");
  await clickSel('.status button[title="Uma página"]');
  await waitFor(`document.querySelectorAll(".spread").length === 0`, "back to one page");

  // --- convert to Word and to text ---
  const docx = join(tmp, "sample.docx"),
    txt = join(tmp, "sample.txt");
  hooks.save.push(docx);
  await tab("Converter");
  await cmd("Word");
  await waitFor(
    `/Documento do Word salvo/.test(document.querySelector(".toast")?.textContent ?? "")`,
    "Word notice",
    60000,
  );
  const zipBytes = readFileSync(docx);
  expect(
    zipBytes.subarray(0, 2).toString() === "PK" && zipBytes.length > 2000,
    `.docx file written (${zipBytes.length} bytes)`,
  );
  expect(zipBytes.includes(Buffer.from("word/document.xml")), "the .docx has the Word document");
  hooks.save.push(txt);
  await cmd("Texto");
  await waitFor(`/Texto salvo/.test(document.querySelector(".toast")?.textContent ?? "")`, "text notice", 60000);
  expect(/Relatório mensal — página 3/.test(readFileSync(txt, "utf8")), ".txt file with the text of the pages");
  await shot("12-convert");

  // --- edit text keeping the embedded font ---
  if (existsSync(fixture("fonts.pdf"))) {
    await openViaDialog(fixture("fonts.pdf"));
    await rendered(0);
    await tab("Editar");
    await cmd("Editar texto");
    await waitFor(`document.querySelectorAll(".eblock").length > 0`, "text blocks");
    const blocks = await engine("pageText", 0);
    const bi = blocks.findIndex((b) => b.lines.some((l) => l.text.includes("Este relatório")));
    const br = await rectOf(".eblock", bi);
    await click(br.x + br.w / 2, br.y + br.h / 2);
    await waitFor(`!!document.querySelector("textarea.editor")`, "paragraph editor");
    expect(
      /Calibri/.test(await js(`getComputedStyle(document.querySelector("textarea.editor")).fontFamily`)),
      "the editor shows the text in Calibri",
    );
    await js(`document.querySelector("textarea.editor").select()`);
    await wc.insertText("Este relatório foi revisado pelo PapyrusPDF. Kátia e Zé conferiram o quadro QGBT.");
    await sleep(200);
    await key("Enter", ["control"]);
    await idle();
    const line = (await engine("pageText", 0)).flatMap((b) => b.lines).find((l) => l.text.includes("revisado"));
    expect(line && line.font === "ABCDEF+Calibri", `new text in the font embedded in the document (${line?.font})`);
    expect(/Windows/.test(await toast()), `notice that letters came from the Windows font (${await toast()})`);
    await tab("Início");
    await cmd("Selecionar");
    await rendered(0);
    await sleep(500);
    await shot("13-original-font");
  } else log("fonts.pdf missing (Calibri is not installed): editing with the original font was not tested");

  // --- OCR in another language ---
  await button("scanned.pdf", ".tabbar");
  await waitFor(`!!document.querySelector(".banner")`, "scanned notice in the tab");
  await tab("Reconhecer texto");
  await js(
    `(() => { const s = document.querySelector(".ocrlang select"); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set; set.call(s, "por+eng"); s.dispatchEvent(new Event("change", { bubbles: true })); })()`,
  );
  await sleep(300);
  expect((await js(`localStorage.getItem("papyrus.ocrLang")`)) === "por+eng", "OCR language kept");
  await shot("14-ocr-language");
  await cmd("Esta página");
  await waitFor(`!document.querySelector(".busy")`, "OCR in Portuguese + English", 180000);
  expect((await engine("search", "Manaus")).length >= 1, "OCR with two languages recognised the text");
  // --- remove watermark ---
  await button("sample.pdf", ".tabbar");
  await waitFor(
    `document.querySelectorAll(".page").length === 3 && !document.querySelector(".busy")`,
    "sample back in front",
  );
  await tab("Editar");
  await cmd("Marca d'água");
  await waitFor(`document.querySelector(".modal h2")?.textContent === "Marca d'água"`, "watermark form");
  await button("Aplicar em todas as páginas", ".modal");
  await settle();
  expect((await engine("search", "CONFIDENCIAL")).length === 3, "watermark applied on the 3 pages");
  await cmd("Remover marca d'água");
  await waitFor(
    `/Marca d'água removida de 3 página/.test(document.querySelector(".toast")?.textContent ?? "")`,
    "removal notice",
  );
  expect((await engine("search", "CONFIDENCIAL")).length === 0, "watermark removed from the 3 pages");
  expect((await engine("search", "Manaus")).length === 3, "the text of the pages stays");
  await key("Z", ["control"]);
  await settle();
  expect((await engine("search", "CONFIDENCIAL")).length === 3, "Ctrl+Z brings the mark back");
  await key("Z", ["control"]);
  await settle();

  // --- protect: generated password, copy for a recipient and pages as images ---
  const copyPath = join(tmp, "sample_Joao_Silva.pdf");
  hooks.save.push(copyPath);
  await tab("Proteger");
  await cmd("Proteger com senha");
  await waitFor(`document.querySelector(".modal h2")?.textContent === "Proteger com senha"`, "protect form");
  await clickSel(".fld-action");
  await sleep(200);
  const pw = await js(`document.querySelector("#f-pw").value`);
  expect(
    /^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/.test(pw) && (await js(`document.querySelector("#f-pw2").value`)) === pw,
    `strong password generated and repeated (${pw})`,
  );
  expect((await js(`document.querySelector("#f-pw").type`)) === "text", "the generated password is visible");
  expect(
    /Muito forte/.test(await js(`document.querySelector(".fld-note")?.textContent ?? ""`)),
    "the meter shows Muito forte",
  );
  const rr = await rectOf("#f-recipient");
  await click(rr.x + rr.w / 2, rr.y + rr.h / 2);
  await wc.insertText("João Silva");
  await js(
    `(() => { const s = document.querySelector("#f-img"); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set; set.call(s, "150"); s.dispatchEvent(new Event("change", { bubbles: true })); })()`,
  );
  await sleep(300);
  await shot("15-protect");
  await button("Proteger e salvar…", ".modal");
  await waitFor(
    `/Cópia para João Silva salva/.test(document.querySelector(".toast")?.textContent ?? "")`,
    "copy notice",
    60000,
  );
  expect(
    (await activeTab()) === "sample.pdf" && (await engine("search", "Manaus")).length === 3,
    "the open document is still the same",
  );
  const chk = await callEngine("open", [new Uint8Array(readFileSync(copyPath)), "copy"], 999);
  expect(chk.pageCount === 0 && (await callEngine("needsPassword", [], 999)), "the copy asks for a password");
  const ok = await callEngine("unlock", [pw], 999);
  const words = (await callEngine("pageText", [0], 999)).length;
  expect(ok.pageCount === 3 && words === 0, "the generated password opens the copy, which became an image (no text)");
  await callEngine("dispose", [], 999);

  // --- combine PDFs ---
  const tabsBefore = (await tabs()).length;
  hooks.open.push([fixture("sample.pdf"), fixture("form.pdf")]);
  await tab("Início");
  await cmd("Combinar");
  await waitFor(
    `document.querySelectorAll(".page").length === 4 && !document.querySelector(".busy")`,
    "PDFs combined in a new tab",
    30000,
  );
  expect(
    (await tabs()).length === tabsBefore + 1 && (await engine("info")).pageCount === 4,
    "the 3 pages of one PDF and the page of the other are in a new PDF",
  );

  log("PASSED: tabs, two pages, full screen, convert, original font, OCR, watermark, protection and combine");
}
