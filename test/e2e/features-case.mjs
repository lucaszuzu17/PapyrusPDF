import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { log, OUT, sleep } from "./driver.mjs";

// ---------- features of version 0.2 ----------
export async function featuresCase({
  win,
  hooks,
  userData,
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
  toScreen,
  idle,
  rendered,
}) {
  const tmp = join(OUT, "features");
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const tab = (name) => button(name, ".ribbon-tabs");
  const cmd = (name) => button(name, ".ribbon-body");
  const form = (title) =>
    waitFor(`document.querySelector(".modal h2")?.textContent === ${JSON.stringify(title)}`, `dialog “${title}”`);
  const noModal = () => waitFor(`!document.querySelector(".modal")`, "dialog closed");
  const select = (id, value) =>
    js(
      `(() => { const s = document.querySelector("#f-${id}"); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event("change", { bubbles: true })); return s.value; })()`,
    );
  const type = async (sel, text) => {
    const r = await rectOf(sel);
    await click(r.x + r.w / 2, r.y + r.h / 2);
    await wc.insertText(text);
    await sleep(120);
  };
  const toast = () => js(`document.querySelector(".toast")?.textContent ?? ""`);
  const waitToast = (re, what) =>
    waitFor(`${re}.test(document.querySelector(".toast")?.textContent ?? "")`, what, 60000);
  const settle = async () => {
    await sleep(250);
    await idle();
    await sleep(150);
  };
  const allText = async (p) => (await engine("pageText", p)).flatMap((b) => b.lines.map((l) => l.text)).join("\n");
  const fixture = (n) => resolve("test/fixtures", n);

  // --- number pages ---
  await tab("Editar");
  await cmd("Numerar páginas");
  await form("Numerar páginas");
  await select("fmt", "Página {p} de {n}");
  await button("Numerar", ".modal");
  await noModal();
  await settle();
  expect(/Página 2 de 3/.test(await allText(1)), "numbering “Página 2 de 3” written on page 2");

  // --- header and footer (validation + placeholders) ---
  await cmd("Cabeçalho e rodapé");
  await form("Cabeçalho e rodapé");
  await button("Aplicar", ".modal");
  await waitFor(`!!document.querySelector(".form-error")`, "empty form notice");
  await type("#f-tr", "{arquivo} — {data}");
  await button("Aplicar", ".modal");
  await noModal();
  await settle();
  expect(/sample — \d{2}\/\d{2}\/\d{4}/.test(await allText(0)), "header with the file name and date");

  // --- watermark ---
  await cmd("Marca d'água");
  await form("Marca d'água");
  await button("Aplicar em todas as páginas", ".modal");
  await noModal();
  await settle();
  expect((await engine("search", "CONFIDENCIAL")).length === 3, "watermark on the 3 pages");

  // --- stamp ---
  await tab("Comentar");
  await cmd("Carimbo");
  await form("Carimbo");
  await type("#f-name", "Maria Silva");
  await button("Usar carimbo", ".modal");
  await noModal();
  const sp = await toScreen(0, 430, 700);
  await click(sp[0], sp[1]);
  await settle();
  const stamps = (await engine("annotations", 0)).filter((x) => x.kind === "Stamp");
  expect(stamps.length === 1 && stamps[0].rect[2] - stamps[0].rect[0] > 100, "stamp placed on the page");
  await tab("Início");
  await cmd("Selecionar");
  await rendered(0);
  await sleep(500);
  await js(`document.querySelector(".viewer").scrollTop = 0`);
  await sleep(400);
  await shot("08a-header-watermark");
  await toScreen(0, 430, 700);
  await sleep(500);
  await shot("08b-stamp-footer");

  // --- insert an image as a page ---
  const photoPath = join(tmp, "photo.png");
  const b64 =
    await js(`(() => { const c = document.createElement("canvas"); c.width = 2400; c.height = 1600; const g = c.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 2400, 1600); gr.addColorStop(0, "#27496d"); gr.addColorStop(0.5, "#e8a33d"); gr.addColorStop(1, "#7a2e2e"); g.fillStyle = gr; g.fillRect(0, 0, 2400, 1600);
    const d = g.getImageData(0, 0, 2400, 1600); let s = 7; for (let i = 0; i < d.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const n = (s % 31) - 15; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } g.putImageData(d, 0, 0);
    return c.toDataURL("image/png").split(",")[1]; })()`);
  writeFileSync(photoPath, Buffer.from(b64, "base64"));
  hooks.open.push([photoPath]);
  await tab("Organizar");
  await cmd("Inserir imagem");
  await settle();
  let inf = await engine("info");
  expect(inf.pageCount === 4 && Math.round(inf.pages[1].width) === 842, "image inserted as page 2 (A4 landscape)");

  // --- print (in the tests, the print window becomes a PDF) ---
  const printed = join(tmp, "printed.pdf");
  hooks.printTo = printed;
  await key("P", ["control"]);
  await waitFor(`!!document.querySelector(".busy")`, "preparing to print").catch(() => {});
  await settle();
  expect(existsSync(printed) && statSync(printed).size > 10000, "printing made the pages");

  // --- print the same mixed document through the print dialog, with its full options (R7) ---
  const printedFull = join(tmp, "printed-options.pdf");
  hooks.printTo = null; // with no ready-made answer, Ctrl+P opens the dialog
  await key("P", ["control"]);
  await waitFor(`!!document.querySelector(".print-modal")`, "print dialog");
  hooks.printTo = printedFull;
  await button("Imprimir", ".pm-foot");
  await waitFor(`!document.querySelector(".print-modal")`, "printing through the dialog finished", 60000);
  await settle();
  expect(existsSync(printedFull) && statSync(printedFull).size > 10000, "printing through the dialog made the pages");

  // --- export as images ---
  const png = join(tmp, "page.png");
  hooks.save.push(png);
  await tab("Converter");
  await cmd("Imagem");
  await form("Exportar como imagem");
  await button("Exportar…", ".modal");
  await noModal();
  await settle();
  expect(existsSync(png) && readFileSync(png).subarray(1, 4).toString() === "PNG", "page exported as PNG");
  await tab("Início");

  // --- compress ---
  const small = join(tmp, "compressed.pdf");
  hooks.save.push(small);
  await cmd("Otimizar");
  await form("Otimizar e comprimir PDF");
  await select("level", "strong");
  await button("Otimizar e salvar…", ".modal");
  await noModal();
  await waitToast("/De .+ para .+ \\(−\\d+%\\)/", "notice with the size reduction");
  log("  ", await toast());
  expect(
    existsSync(small) && statSync(small).size < statSync(photoPath).size,
    `compressed file smaller than the original photo (${statSync(small).size} < ${statSync(photoPath).size})`,
  );
  expect((await engine("info")).pageCount === 4, "open document intact after compressing");

  // --- recent files remember the page ---
  await js(
    `(() => { const i = document.querySelector(".pgnum"); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "3"); i.dispatchEvent(new Event("input", { bubbles: true })); i.form.requestSubmit(); })()`,
  );
  // the page is noted a moment after the jump, and that moment is not always the same
  let rec = [],
    mine;
  for (const t0 = Date.now(); Date.now() - t0 < 10000; await sleep(200)) {
    rec = await js(`window.papyrus.recentList()`);
    mine = rec.find((r) => /sample\.pdf$/i.test(r.path));
    if (mine?.page === 2) break;
  }
  expect(
    mine && mine.page === 2,
    `the recent files keep page 3 of sample.pdf (${JSON.stringify(rec.map((r) => [r.name, r.page]))})`,
  );
  expect(existsSync(join(userData, "recent-files.json")), "list of recent files written to the profile");

  // --- protect with a password ---
  const locked = join(tmp, "protected.pdf");
  hooks.save.push(locked);
  await tab("Proteger");
  await cmd("Proteger com senha");
  await form("Proteger com senha");
  await type("#f-pw", "segredo123");
  await type("#f-pw2", "outra");
  await button("Proteger e salvar…", ".modal");
  await waitFor(
    `/não são iguais/.test(document.querySelector(".form-error")?.textContent ?? "")`,
    "notice of different passwords",
  );
  await js(`document.querySelector("#f-pw2").select()`);
  await wc.insertText("segredo123");
  await js(`document.querySelector("#f-copy").click()`);
  await button("Proteger e salvar…", ".modal");
  await noModal();
  await settle();
  inf = await engine("info");
  expect(
    existsSync(locked) && inf.encrypted && inf.pageCount === 4 && !inf.dirty,
    "protected copy written and opened in place of the document",
  );
  expect(/protected\.pdf/.test(win.getTitle()), `the title shows the protected file (${win.getTitle()})`);
  expect(/Página 2 de 3/.test(await allText(2)), "content of the protected file still readable");
  expect((await js(`document.querySelector(".pgnum").value`)) === "3", "stays on the page it was at");

  // --- remove the protection ---
  const free = join(tmp, "unprotected.pdf");
  hooks.save.push(free);
  await cmd("Remover proteção");
  await form("Remover proteção");
  await button("Remover e salvar…", ".modal");
  await noModal();
  await settle();
  inf = await engine("info");
  expect(existsSync(free) && !inf.encrypted && inf.pageCount === 4, "protection removed");
  await rendered(2);
  await sleep(300);

  // --- drag and drop: a PDF opens ---
  const dropFiles = (files) =>
    js(`(async () => {
    const dt = new DataTransfer();
    for (const f of ${JSON.stringify(files)}) dt.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
    window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 250));
    const shown = !!document.querySelector(".dropzone");
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    return shown;
  })()`);
  const asDrop = (path, name, type) => ({ name, type, b64: readFileSync(path).toString("base64") });
  const zone = await dropFiles([asDrop(fixture("form.pdf"), "form.pdf", "application/pdf")]);
  expect(zone, "the “Solte para abrir” area appears while dragging");
  await waitFor(
    `document.querySelectorAll(".page").length === 1 && !document.querySelector(".busy")`,
    "dropped PDF open",
  );
  expect(/form\.pdf/.test(win.getTitle()), `the dropped PDF opened (${win.getTitle()})`);

  // --- drag images over an open document: they become pages ---
  await dropFiles([asDrop(photoPath, "a.png", "image/png"), asDrop(photoPath, "b.png", "image/png")]);
  await waitFor(
    `document.querySelectorAll(".page").length === 3 && !document.querySelector(".busy")`,
    "dropped images became pages",
    30000,
  );
  expect((await engine("info")).dirty, "document marked as changed");

  // --- create a PDF from images: opens in a new tab (the changed document stays open) ---
  hooks.open.push([photoPath, photoPath]);
  await tab("Início");
  await cmd("De imagens");
  await form("Criar PDF a partir de imagens");
  await select("page", "image");
  await button("Criar PDF", ".modal");
  await waitFor(
    `document.querySelectorAll(".page").length === 2 && !document.querySelector(".busy")`,
    "PDF created from the images",
    30000,
  );
  expect((await js(`document.querySelectorAll(".doctab").length`)) === 3, "the new PDF opened in a third tab");
  inf = await engine("info");
  expect(
    inf.pageCount === 2 && Math.round(inf.pages[0].width) === 842 && Math.round(inf.pages[0].height) === 561,
    `pages of the image's size (${inf.pages[0].width}×${inf.pages[0].height})`,
  );
  await rendered(0);
  await sleep(400);
  await shot("09-from-images");

  // --- second instance: the PDF opens in the window that already exists ---
  const { app } = await import("electron");
  const args = app.isPackaged ? [fixture("sample.pdf")] : [process.argv[1], fixture("sample.pdf")];
  const child = spawn(process.execPath, args, { env: process.env, stdio: "ignore" });
  const code = await new Promise((r) => child.on("exit", r));
  expect(code === 0, "the second instance ends on its own");
  await waitFor(
    `document.querySelectorAll(".page").length === 3 && !document.querySelector(".busy")`,
    "PDF of the second instance open",
    30000,
  );
  expect(
    (await js(`document.querySelectorAll(".doctab").length`)) === 4,
    "PDF of the second instance opened in a new tab",
  );
  expect(/sample\.pdf/.test(win.getTitle()), `the second instance handed over the file (${win.getTitle()})`);
  expect((await js(`document.querySelector(".pgnum").value`)) === "3", "reopened at page 3, where it was");

  // --- final checks on the saved files ---
  let chk = await engine("open", new Uint8Array(readFileSync(locked)), "check");
  expect(chk.pageCount === 0 && (await engine("needsPassword")), "the protected file asks for a password");
  let wrong = false;
  try {
    await engine("unlock", "errada");
  } catch {
    wrong = true;
  }
  expect(wrong, "the wrong password is refused");
  chk = await engine("unlock", "segredo123");
  expect(chk.pageCount === 4 && chk.encrypted, "the right password opens the protected file");
  chk = await engine("open", new Uint8Array(readFileSync(printed)), "printed");
  expect(chk.pageCount === 4, `the print has one sheet per page, with no blank sheets (${chk.pageCount})`);
  expect(
    chk.pages.every((p) => p.height > p.width),
    "landscape pages are turned for the upright sheet",
  );
  const px = await engine("render", 1, 0.2);
  let ink = 0;
  for (let i = 0; i < px.rgba.length; i += 4) if (px.rgba[i] < 200 || px.rgba[i + 1] < 200) ink++;
  expect(ink > (px.rgba.length / 4) * 0.5, "the printed sheet of the photo is filled");
  chk = await engine("open", new Uint8Array(readFileSync(printedFull)), "printed-options");
  const sizes = chk.pages.map((p) => `${Math.round(p.width)}×${Math.round(p.height)}`);
  expect(chk.pageCount === 4, `printing through the dialog has one sheet per page, with no extra sheets (${sizes})`);
  expect(
    chk.pages.every((p) => Math.abs(p.width - 595) < 3 && Math.abs(p.height - 842) < 3),
    `every sheet is of the same paper, upright (${sizes})`,
  );
  const photo = await engine("render", 1, 0.2);
  let filled = 0;
  let onEdge = 0;
  for (let y = 0; y < photo.height; y++) {
    for (let x = 0; x < photo.width; x++) {
      const i = (y * photo.width + x) * 4;
      if (photo.rgba[i] >= 200 && photo.rgba[i + 1] >= 200) continue;
      filled++;
      if (Math.min(x, y, photo.width - 1 - x, photo.height - 1 - y) < 3) onEdge++;
    }
  }
  const share = filled / (photo.width * photo.height);
  expect(share > 0.7, `the landscape photo takes the whole sheet (${Math.round(share * 100)}%)`);
  expect(onEdge === 0, "the landscape photo is not cut at the edge of the sheet");
  chk = await engine("open", new Uint8Array(readFileSync(small)), "compressed");
  expect(
    chk.pageCount === 4 && (await engine("search", "CONFIDENCIAL")).length === 3,
    "the compressed file keeps pages and text",
  );

  // --- settings saved by 1.0.2 come along, and a signature deleted afterwards stays deleted (FR5.5) ---
  const reload = async () => {
    const loaded = new Promise((r) => wc.once("did-finish-load", r));
    wc.reload();
    await loaded;
    await waitFor(`!!document.querySelector(".home-screen")`, "page of the window started again");
    await sleep(500);
    hooks.open.push([fixture("sample.pdf")]);
    // the button and not Ctrl+O: the home screen shows a moment before the page listens to the keyboard
    await button("Abrir Arquivo", ".home-rail");
    await waitFor(
      `document.querySelectorAll(".page").length === 3 && !document.querySelector(".busy")`,
      "sample open after the restart",
      30000,
    );
  };
  const saved = (name) => js(`localStorage.getItem(${JSON.stringify(name)})`);
  const theme = () => js(`document.documentElement.getAttribute("data-theme")`);
  const canDelete = () =>
    js(
      `[...document.querySelectorAll(".ribbon-body button")].some((b) => b.textContent.trim() === "Apagar salva" && !b.disabled)`,
    );
  const otherTheme = (await theme()) === "dark" ? "light" : "dark";
  await js(`(() => {
    const c = document.createElement("canvas"); c.width = 120; c.height = 50;
    const g = c.getContext("2d"); g.lineWidth = 6; g.moveTo(5, 45); g.lineTo(60, 5); g.lineTo(115, 45); g.stroke();
    localStorage.clear();
    localStorage.setItem("papiro.theme", "${otherTheme}");
    localStorage.setItem("papiro.layout", "double");
    localStorage.setItem("papiro.signature", c.toDataURL("image/png"));
  })()`);
  await reload();
  expect((await theme()) === otherTheme, "theme saved by 1.0.2 in effect");
  expect((await js(`document.querySelectorAll(".spread").length`)) === 2, "layout saved by 1.0.2 in effect");
  await tab("Preencher e assinar");
  await cmd("Assinar");
  await rendered(0);
  const at = await toScreen(0, 300, 600);
  await click(at[0], at[1]);
  await settle();
  expect(
    (await engine("annotations", 0)).some((x) => x.kind === "Stamp"),
    "signature saved by 1.0.2 placed on the page with no question",
  );
  expect(
    !!(await saved("papiro.signature")) && (await saved("papiro.signature")) === (await saved("papyrus.signature")),
    "the signature is under the new name too, and the old one stays for 1.0.2",
  );
  await cmd("Apagar salva");
  expect(!(await canDelete()), "signature deleted");
  expect(
    (await saved("papyrus.signature")) === null && (await saved("papiro.signature")) === null,
    "no copy of the deleted signature stays, under either name",
  );
  await reload();
  await tab("Preencher e assinar");
  expect(!(await canDelete()), "the deleted signature does not come back after another restart");
  expect((await theme()) === otherTheme, "the theme is still in effect");
  log("PASSED: 0.2 features");
}
