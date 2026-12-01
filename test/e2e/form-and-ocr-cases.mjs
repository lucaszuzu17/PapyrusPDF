import { log, sleep } from "./driver.mjs";

export async function formCase({ wc, js, engine, waitFor, expect, shot, click, key, rectOf, idle, rendered }) {
  await shot("06a-form");
  await waitFor(`document.querySelectorAll(".field").length === 3`, "form fields");
  const f = await rectOf("input.field");
  await click(f.x + 10, f.y + f.h / 2);
  await wc.insertText("Maria Silva");
  await key("Tab");
  await idle();
  const cb = await rectOf("input.field.check");
  await click(cb.x + cb.w / 2, cb.y + cb.h / 2);
  await idle();
  await js(
    `(() => { const s = document.querySelector("select.field"); s.value = "SP"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`,
  );
  await idle();
  await sleep(300);
  const fields = await engine("fields", 0);
  const v = Object.fromEntries(fields.map((x) => [x.name, x.value]));
  expect(v.nome === "Maria Silva", `field nome = ${v.nome}`);
  expect(v.aceito !== "Off" && v.aceito !== "", `box ticked (${v.aceito})`);
  expect(v.estado === "SP", `list = ${v.estado}`);
  await rendered(0);
  await sleep(400);
  await shot("06b-form-filled");
  log("PASSED: form");
}

export async function ocrCase({ wc, engine, waitFor, expect, shot, key, button }) {
  await waitFor(`!!document.querySelector(".banner")`, "notice of a scanned document");
  await shot("07a-scanned");
  expect((await engine("search", "Manaus")).length === 0, "before the OCR the search finds nothing");
  await button("Reconhecer texto (OCR)", ".banner");
  await waitFor(`!document.querySelector(".banner") && !document.querySelector(".busy")`, "OCR finished", 180000);
  const hits = await engine("search", "Manaus");
  expect(hits.length >= 1, "after the OCR the search finds the text");
  await key("F", ["control"]);
  await waitFor(`!!document.querySelector(".search input")`, "search panel");
  await wc.insertText("coração");
  await key("Enter");
  await waitFor(`document.querySelectorAll(".hit").length > 0`, "search highlight on the scan");
  await sleep(300);
  await shot("07b-ocr-search");
  log("PASSED: OCR");
}
