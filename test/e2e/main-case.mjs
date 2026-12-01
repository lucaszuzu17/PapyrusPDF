import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { log, OUT, sleep } from "./driver.mjs";

export async function mainCase({
  wc,
  js,
  engine,
  waitFor,
  expect,
  shot,
  mouse,
  click,
  drag,
  dragWhileBusy,
  key,
  rectOf,
  button,
  toScreen,
  idle,
  rendered,
}) {
  await shot("01-open");

  // --- the window runs isolated from the system (ADR-005) ---
  const { app } = await import("electron");
  const renderer = app.getAppMetrics().find((m) => m.pid === wc.getOSProcessId());
  expect(renderer?.sandboxed === true, `the window runs in the Windows sandbox (${renderer?.integrityLevel})`);

  // --- edit text ---
  await button("Editar", ".ribbon-tabs");
  await button("Editar texto", ".ribbon-body");
  await waitFor(`document.querySelectorAll(".eblock").length > 0`, "text blocks");
  const blocks = await engine("pageText", 0);
  const bi = blocks.findIndex((b) => b.lines.some((l) => l.text.includes("Este parágrafo")));
  expect(bi >= 0, "sample paragraph found");
  const br = await rectOf(".eblock", bi);
  await click(br.x + br.w / 2, br.y + br.h / 2);
  await waitFor(`!!document.querySelector("textarea.editor")`, "paragraph editor");
  await js(`document.querySelector("textarea.editor").select()`);
  await wc.insertText(
    "Texto reescrito pelo PapyrusPDF: este parágrafo foi editado dentro do PDF, com quebra automática de linha, mantendo fonte e cor originais.",
  );
  await sleep(200);
  await shot("02a-editing");
  await key("Enter", ["control"]);
  await idle();
  const txt = (await engine("pageText", 0)).flatMap((b) => b.lines.map((l) => l.text)).join(" ");
  expect(
    txt.includes("Texto reescrito pelo PapyrusPDF") && !txt.includes("Este parágrafo de exemplo"),
    "paragraph replaced in the PDF",
  );
  expect(txt.includes("Segundo bloco"), "rest of the page preserved");
  await rendered(0);
  await sleep(300);
  await shot("02b-edited");

  // --- highlight ---
  await button("Comentar", ".ribbon-tabs");
  await button("Realçar", ".ribbon-body");
  await sleep(300);
  const line = (await engine("pageText", 0)).flatMap((b) => b.lines).find((l) => l.text.includes("Segundo bloco"));
  const a = await toScreen(0, line.bbox[0] + 1, (line.bbox[1] + line.bbox[3]) / 2);
  const b = await toScreen(0, line.bbox[2] - 1, (line.bbox[1] + line.bbox[3]) / 2);
  await drag(a[0], a[1], b[0], b[1]);
  await idle();
  let ann = await engine("annotations", 0);
  expect(
    ann.some((x) => x.kind === "Highlight"),
    "highlight created",
  );

  // --- pencil ---
  await button("Lápis", ".ribbon-body");
  const i0 = await toScreen(0, 100, 470),
    i1 = await toScreen(0, 300, 520);
  await drag(i0[0], i0[1], i1[0], i1[1], 20);
  await idle();

  // --- draw and highlight while the window is busy: nothing of the gesture is lost ---
  const inks = async () => (await engine("annotations", 0)).filter((x) => x.kind === "Ink");
  const before = (await inks()).length;
  const v = [await toScreen(0, 100, 560), await toScreen(0, 150, 600), await toScreen(0, 200, 560)];
  await dragWhileBusy(v);
  await idle();
  const drawn = await inks();
  expect(drawn.length === before + 1, `a stroke while the window is busy was created (${before} → ${drawn.length})`);
  const [vx0, vy0, vx1, vy1] = drawn[drawn.length - 1].rect;
  expect(vx1 - vx0 > 95 && vy1 - vy0 > 35, `the stroke has the shape drawn (${vx1 - vx0} x ${vy1 - vy0} pt)`);
  await click(...v[0]);
  await idle();
  expect((await inks()).length === before + 1, "a click of the pencil, without moving, creates no stroke");

  await button("Realçar", ".ribbon-body");
  await sleep(300);
  const busyLine = (await engine("pageText", 0)).flatMap((x) => x.lines).find((l) => l.text.includes("reescrito"));
  const ly = (busyLine.bbox[1] + busyLine.bbox[3]) / 2;
  const known = new Set((await engine("annotations", 0)).map((x) => x.id));
  await dragWhileBusy([await toScreen(0, busyLine.bbox[0] + 1, ly), await toScreen(0, busyLine.bbox[2] - 1, ly)]);
  await idle();
  const marked = (await engine("annotations", 0)).find((x) => x.kind === "Highlight" && !known.has(x.id));
  const lineW = busyLine.bbox[2] - busyLine.bbox[0];
  const markedW = marked ? marked.rect[2] - marked.rect[0] : 0;
  expect(markedW > lineW * 0.9, `a highlight while the window is busy covers the line (${markedW} of ${lineW} pt)`);

  // --- rectangle ---
  await button("Retângulo", ".ribbon-body");
  const r0 = await toScreen(0, 340, 450),
    r1 = await toScreen(0, 500, 540);
  await drag(r0[0], r0[1], r1[0], r1[1]);
  await idle();
  // --- note ---
  await button("Nota", ".ribbon-body");
  const n0 = await toScreen(0, 530, 140);
  await click(n0[0], n0[1]);
  await waitFor(`!!document.querySelector(".modal textarea")`, "note dialog");
  await wc.insertText("Revisar este trecho antes de enviar.");
  await key("Enter", ["control"]);
  await idle();
  ann = await engine("annotations", 0);
  await shot("02c-drawings");
  expect(
    ["Ink", "Square", "Text"].every((k) => ann.some((x) => x.kind === k)),
    `pencil, rectangle and note created (${ann.map((x) => x.kind).join(", ")})`,
  );

  // --- drawn signature ---
  await button("Preencher e assinar", ".ribbon-tabs");
  await button("Nova assinatura", ".ribbon-body");
  await waitFor(`!!document.querySelector(".sigpad")`, "signature frame");
  const pad = await rectOf(".sigpad");
  const pts = Array.from({ length: 40 }, (_, k) => [pad.x + 60 + k * 11, pad.y + 110 + Math.sin(k / 3) * 35]);
  mouse("mouseDown", ...pts[0]);
  for (const p of pts) {
    mouse("mouseMove", ...p);
    await sleep(8);
  }
  mouse("mouseUp", ...pts[pts.length - 1]);
  await sleep(150);
  await button("Usar assinatura", ".modal");
  await sleep(200);
  const s0 = await toScreen(0, 420, 640);
  await click(s0[0], s0[1]);
  await idle();
  ann = await engine("annotations", 0);
  expect(
    ann.some((x) => x.kind === "Stamp"),
    "signature applied",
  );
  await button("Selecionar", ".ribbon-body").catch(async () => {
    await button("Início", ".ribbon-tabs");
    await button("Selecionar", ".ribbon-body");
  });
  await rendered(0);
  await sleep(400);
  await shot("03-annotations");

  // --- search ---
  await key("F", ["control"]);
  await waitFor(`!!document.querySelector(".search input")`, "search panel");
  await wc.insertText("Manaus");
  await key("Enter");
  await waitFor(`document.querySelectorAll(".hit").length > 0`, "search highlights");
  const hits = await engine("search", "Manaus");
  expect(hits.length === 2, `the search found ${hits.length} (pages 2 and 3; page 1 was rewritten)`);
  await sleep(300);
  await shot("04-search");

  // --- organise ---
  await button("Organizar", ".ribbon-tabs");
  await button("Miniaturas", ".ribbon-body");
  await waitFor(`document.querySelectorAll(".org-item").length === 3`, "grid of thumbnails");
  const t3 = await rectOf(".org-item", 2);
  await click(t3.x + t3.w / 2, t3.y + t3.h / 2);
  await button("Girar →", ".ribbon-body");
  await idle();
  expect((await engine("info")).pages[2].width === 842, "page 3 turned");
  await sleep(800);
  await shot("05-organise");
  await key("Z", ["control"]);
  await idle();
  expect((await engine("info")).pages[2].width === 595, "undo (Ctrl+Z) undid the turn");

  // --- save and reopen ---
  const bytes = await engine("save");
  writeFileSync(join(OUT, "result.pdf"), bytes);
  const check = await engine("open", bytes, "verification");
  const kinds = (await engine("annotations", 0)).map((x) => x.kind).sort();
  expect(
    check.pageCount === 3 && ["Highlight", "Ink", "Square", "Stamp", "Text"].every((k) => kinds.includes(k)),
    `the saved PDF has the annotations (${kinds.join(", ")})`,
  );
  log("PASSED: main scenario");
}
