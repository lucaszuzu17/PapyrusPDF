// The printed layout: every sheet fits the one paper of the job, also when pages are mixed (R7, FR6.7).
// node --test test/print-layout.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { mupdf } from "../src/engine/core.ts";
import { buildPrintHtml, isPrintFolder, PRINT_FOLDER_PREFIX } from "../src/main/print-layout.ts";
import type { PrintSheetInfo } from "../src/shared/engine-actions.ts";
import { defaultPrintOptions, type PrintJobOptions } from "../src/shared/print-types.ts";

type Job = ReturnType<typeof buildPrintHtml>;
type Point = [number, number];

/** A page of `w` by `h` millimetres, as `printFiles` hands it over. */
function page(index: number, w: number, h: number): PrintSheetInfo {
  return { name: `p${index + 1}.svg`, w: w / 25.4, h: h / 25.4, wMm: w, hMm: h, pageIndex: index, vector: true };
}
const portrait = (index: number) => page(index, 210, 297);
const landscape = (index: number) => page(index, 297, 210);

function layout(sheets: PrintSheetInfo[], opts: Partial<PrintJobOptions> = {}): Job {
  return buildPrintHtml(sheets, { ...defaultPrintOptions(), ...opts });
}

const bodyOf = (job: Job): string => /<body>([\s\S]*)<\/body>/.exec(job.html)?.[1] ?? "";
const pageRuleOf = (job: Job): string => /@page \{[^}]*\}/.exec(job.html)?.[0] ?? "";

/** The size of the one `@page`, in millimetres. */
function pageSize(job: Job): Point {
  const size = /size: ([\d.]+)mm ([\d.]+)mm/.exec(pageRuleOf(job));
  assert.ok(size, "the job has one page size");
  return [Number(size[1]), Number(size[2])];
}

/** The HTML of each printed sheet, in order. */
function sheetsOf(job: Job): string[] {
  return bodyOf(job)
    .split(/(?=<div class="sheet)/)
    .filter(Boolean);
}

/** The `property` of an inline style, in millimetres. */
function mm(style: string, property: string): number {
  const found = new RegExp(`(?:^|;)${property}:(-?[\\d.]+)mm`).exec(style);
  assert.ok(found, `${property} in "${style}"`);
  return Number(found[1]);
}

/** The inline style of each `div` and `img` of a sheet, outermost first. */
const stylesOf = (sheet: string): string[] =>
  [...sheet.matchAll(/<(?:div|img)[^>]*? style="([^"]*)"/g)].map((m) => m[1]);

/**
 * The corners of a sheet's content (the page image, or the tile of a poster) on the paper, in millimetres:
 * top left, top right, bottom right, bottom left, as they stand in the page itself. Follows the CSS: the
 * content is centred or at the top left of its box, and the box may be moved and turned on the sheet.
 */
function contentCorners(sheet: string): Point[] {
  const styles = stylesOf(sheet);
  const box = styles.length > 2 && /transform:/.test(styles[1]) ? styles[1] : styles[0];
  const content = styles[styles.indexOf(box) + 1];
  const [boxW, boxH, w, h] = [mm(box, "width"), mm(box, "height"), mm(content, "width"), mm(content, "height")];
  const centred = /align-items:center;justify-content:center/.test(box);
  const [x, y] = centred ? [(boxW - w) / 2, (boxH - h) / 2] : [0, 0];
  const corners: Point[] = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  const move = /translate\((-?[\d.]+)mm,(-?[\d.]+)mm\)( rotate\(90deg\))?/.exec(box);
  if (!move) return corners;
  assert.match(box, /position:absolute;left:0;top:0;/, "the box starts at the corner of the sheet");
  assert.match(box, /transform-origin:0 0;/, "the box turns about its own corner");
  // CSS applies the transforms from the right: first the quarter turn clockwise, then the move.
  return corners.map(([cx, cy]) => {
    const [tx, ty] = move[3] ? [-cy, cx] : [cx, cy];
    return [tx + Number(move[1]), ty + Number(move[2])];
  });
}

function assertInside(corners: Point[], [w, h]: Point, what: string): void {
  for (const [x, y] of corners) {
    assert.ok(x >= -0.01 && y >= -0.01 && x <= w + 0.01 && y <= h + 0.01, `${what}: (${x}, ${y}) is off the paper`);
  }
}

/** Every sheet is exactly the paper, its content lies on it, and the print call is given that same paper. */
function assertNothingCut(job: Job, sheets: number, what: string): void {
  const paper = pageSize(job);
  const printed = sheetsOf(job);
  assert.equal(printed.length, sheets, `${what}: number of sheets`);
  for (const [i, sheet] of printed.entries()) {
    const style = stylesOf(sheet)[0];
    assert.deepEqual([mm(style, "width"), mm(style, "height")], paper, `${what}: sheet ${i + 1} is the paper's size`);
    assertInside(contentCorners(sheet), paper, `${what}: sheet ${i + 1}`);
  }
  const [short, long] = [...paper].sort((a, b) => a - b);
  assert.deepEqual(
    job.pageSizeMicrons,
    { width: short * 1000, height: long * 1000 },
    `${what}: paper of the print call`,
  );
  assert.equal(job.landscape, paper[0] > paper[1], `${what}: orientation of the print call`);
}

test("R7 regression: scale mode with portrait and landscape pages prints every sheet on the one paper", () => {
  assertNothingCut(layout([portrait(0), landscape(1)]), 2, "portrait first");
  assertNothingCut(layout([landscape(0), portrait(1), landscape(2)]), 3, "landscape first");
  assertNothingCut(layout([landscape(0), portrait(1)], { autoCenter: false, paperSize: "Letter" }), 2, "not centred");
});

test("R7 regression: poster mode with portrait and landscape pages prints every tile on the one paper", () => {
  const poster = { handling: "poster" } as const;
  assertNothingCut(layout([page(0, 297, 420), page(1, 420, 297)], poster), 8, "portrait first");
  assertNothingCut(layout([page(0, 420, 297), page(1, 297, 420)], poster), 8, "landscape first");
});

test("R7 regression: paper by PDF page size with A4 and A3 pages uses a paper that fits the largest", () => {
  const byPdfSize = { choosePaperByPdfSize: true } as const;
  const a4First = layout([page(0, 210, 297), page(1, 297, 420)], byPdfSize);
  assertNothingCut(a4First, 2, "A4 first");
  assert.deepEqual(pageSize(a4First), [297, 420]);
  const mixed = layout([page(0, 420, 297), page(1, 210, 297), page(2, 297, 210)], byPdfSize);
  assertNothingCut(mixed, 3, "A3 landscape first");
  assert.deepEqual(pageSize(mixed), [297, 420]);
  // One narrow and one short page: the paper is as wide as one and as tall as the other.
  const odd = layout([page(0, 100, 400), page(1, 200, 210)], byPdfSize);
  assertNothingCut(odd, 2, "narrow and short");
  assert.deepEqual(pageSize(odd), [200, 400]);
});

test("in a mixed job a sideways page keeps its size and is turned clockwise, as the quick print path does", () => {
  const [upright, sideways] = sheetsOf(layout([portrait(0), landscape(1)]));
  assert.deepEqual(
    upright,
    '<div class="sheet" style="width:210.00mm;height:297.00mm;align-items:center;justify-content:center;">' +
      '<img src="p1.svg" style="width:200.00mm;height:282.86mm;"></div>',
    "the upright sheet is laid out as in a portrait job",
  );
  const image = stylesOf(sideways).at(-1) ?? "";
  assert.deepEqual([mm(image, "width"), mm(image, "height")], [282.86, 200], "same scale as on a landscape sheet");

  // The engine turns a wide page of height `h` with rotate(90), then moves it back by `h` (printSvg in core.ts).
  const m = mupdf.Matrix.concat(mupdf.Matrix.rotate(90), mupdf.Matrix.translate(210, 0));
  const inQuickPath = ([x, y]: Point): Point => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
  const onLandscapeSheet: Point[] = [
    [7.07, 5],
    [289.93, 5],
    [289.93, 205],
    [7.07, 205],
  ];
  for (const [i, corner] of contentCorners(sideways).entries()) {
    const expected = inQuickPath(onLandscapeSheet[i]);
    const apart = Math.hypot(corner[0] - expected[0], corner[1] - expected[1]);
    assert.ok(apart < 0.02, `corner ${i}: (${corner}) should be (${expected})`);
  }
});

test("smaller pages are centred on the job paper, or placed at its top left when centring is off", () => {
  const pages = [page(0, 210, 297), page(1, 297, 420), page(2, 297, 210)];
  const centred = sheetsOf(layout(pages, { choosePaperByPdfSize: true })).map(contentCorners);
  for (const corners of centred) {
    assert.ok(Math.abs((corners[0][0] + corners[2][0]) / 2 - 148.5) < 0.02, `centred across: ${corners}`);
    assert.ok(Math.abs((corners[0][1] + corners[2][1]) / 2 - 210) < 0.02, `centred down: ${corners}`);
  }
  const options = { choosePaperByPdfSize: true, autoCenter: false, scaleMode: "none" } as const;
  const [a4, , a4Sideways] = sheetsOf(layout(pages, options)).map(contentCorners);
  assert.deepEqual(a4[0], [0, 0], "the A4 page starts at the corner of the paper");
  assert.deepEqual(a4Sideways[3], [0, 0], "the turned page's bottom left corner is the paper's top left");
});

test("landscape pages of different sizes share one landscape paper, with nothing turned", () => {
  const job = layout([page(0, 297, 210), page(1, 420, 297)], { choosePaperByPdfSize: true });
  assertNothingCut(job, 2, "landscape only");
  assert.deepEqual(pageSize(job), [420, 297]);
  assert.doesNotMatch(bodyOf(job), /rotate/);
});

// ---------- jobs that print as they did before the fix: the output of the moved code, kept as literals ----------

const STYLE = `html, body { margin: 0; padding: 0; background: #fff; }
.sheet { position: relative; display: flex; overflow: hidden; box-sizing: border-box; break-after: page; break-inside: avoid; }
.sheet:last-child { break-after: auto; }
.sheet img { display: block; flex: none; }
.tile-clip { position: relative; overflow: hidden; box-sizing: border-box; }
.cut { position: absolute; width: 4mm; height: 4mm; pointer-events: none; }
.cut.tl { left: 0; top: 0; border-left: 0.3mm solid #111; border-top: 0.3mm solid #111; }
.cut.tr { right: 0; top: 0; border-right: 0.3mm solid #111; border-top: 0.3mm solid #111; }
.cut.bl { left: 0; bottom: 0; border-left: 0.3mm solid #111; border-bottom: 0.3mm solid #111; }
.cut.br { right: 0; bottom: 0; border-right: 0.3mm solid #111; border-bottom: 0.3mm solid #111; }
.nup-sheet { display: grid; gap: 3mm; padding: 5mm; }
.nup-cell { display: flex; align-items: center; justify-content: center; overflow: hidden; box-sizing: border-box; min-width: 0; min-height: 0; }
`;
const A4 = { width: 210_000, height: 297_000 };
const CENTRED = "align-items:center;justify-content:center;";
const TOP_LEFT = "align-items:flex-start;justify-content:flex-start;";

function assertUnchanged(
  job: Job,
  expected: Pick<Job, "landscape" | "pageSizeMicrons"> & { page: string; body: string },
) {
  const { page: size, body, landscape: isLandscape, pageSizeMicrons } = expected;
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><title>PapyrusPDF</title><style>\n` +
    `@page { size: ${size}; margin: 0; }\n${STYLE}</style></head><body>${body}</body></html>`;
  assert.deepEqual(job, { html, landscape: isLandscape, pageSizeMicrons });
}

test("portrait-only and landscape-only jobs keep their output exactly", () => {
  assertUnchanged(layout([portrait(0), portrait(1)]), {
    page: "210.00mm 297.00mm",
    landscape: false,
    pageSizeMicrons: A4,
    body:
      `<div class="sheet" style="width:210.00mm;height:297.00mm;${CENTRED}"><img src="p1.svg" style="width:200.00mm;height:282.86mm;"></div>` +
      `<div class="sheet" style="width:210.00mm;height:297.00mm;${CENTRED}"><img src="p2.svg" style="width:200.00mm;height:282.86mm;"></div>`,
  });
  assertUnchanged(layout([landscape(0), landscape(1)]), {
    page: "297.00mm 210.00mm",
    landscape: true,
    pageSizeMicrons: A4,
    body:
      `<div class="sheet" style="width:297.00mm;height:210.00mm;${CENTRED}"><img src="p1.svg" style="width:282.86mm;height:200.00mm;"></div>` +
      `<div class="sheet" style="width:297.00mm;height:210.00mm;${CENTRED}"><img src="p2.svg" style="width:282.86mm;height:200.00mm;"></div>`,
  });
  assertUnchanged(layout([page(0, 420, 297)], { choosePaperByPdfSize: true }), {
    page: "420.00mm 297.00mm",
    landscape: true,
    pageSizeMicrons: { width: 297_000, height: 420_000 },
    body: `<div class="sheet" style="width:420.00mm;height:297.00mm;${CENTRED}"><img src="p1.svg" style="width:405.86mm;height:287.00mm;"></div>`,
  });
});

test("a landscape poster keeps its output exactly", () => {
  const marks =
    '<div class="cut tl"></div><div class="cut tr"></div><div class="cut bl"></div><div class="cut br"></div>';
  const tile = (left: string, top: string) =>
    `<div class="sheet" style="width:297.00mm;height:210.00mm;${CENTRED}">` +
    `<div class="tile-clip" style="width:285.00mm;height:198.00mm;">` +
    `<img src="p1.svg" style="position:absolute;left:${left}mm;top:${top}mm;width:420.00mm;height:297.00mm;max-width:none;max-height:none;">` +
    `${marks}</div></div>`;
  assertUnchanged(layout([page(0, 420, 297)], { handling: "poster" }), {
    page: "297.00mm 210.00mm",
    landscape: true,
    pageSizeMicrons: A4,
    body: tile("0.00", "0.00") + tile("-280.00", "0.00") + tile("0.00", "-193.00") + tile("-280.00", "-193.00"),
  });
});

test("a forced orientation, or rotation switched off, turns nothing in a mixed document", () => {
  assertUnchanged(layout([portrait(0), landscape(1)], { orientation: "portrait" }), {
    page: "210.00mm 297.00mm",
    landscape: false,
    pageSizeMicrons: A4,
    body:
      `<div class="sheet" style="width:210.00mm;height:297.00mm;${CENTRED}"><img src="p1.svg" style="width:200.00mm;height:282.86mm;"></div>` +
      `<div class="sheet" style="width:210.00mm;height:297.00mm;${CENTRED}"><img src="p2.svg" style="width:200.00mm;height:141.41mm;"></div>`,
  });
  const look = { autoCenter: false, scaleMode: "none", showBorder: true, grayscale: true } as const;
  assertUnchanged(layout([portrait(0), landscape(1)], { orientation: "landscape", ...look }), {
    page: "297.00mm 210.00mm",
    landscape: true,
    pageSizeMicrons: A4,
    body:
      `<div class="sheet" style="width:297.00mm;height:210.00mm;${TOP_LEFT}"><img src="p1.svg" style="width:210.00mm;height:297.00mm;filter: grayscale(1);outline: 0.35mm solid #333;"></div>` +
      `<div class="sheet" style="width:297.00mm;height:210.00mm;${TOP_LEFT}"><img src="p2.svg" style="width:297.00mm;height:210.00mm;filter: grayscale(1);outline: 0.35mm solid #333;"></div>`,
  });
  assertUnchanged(layout([portrait(0), landscape(1)], { autoRotate: false, paperSize: "Letter" }), {
    page: "215.90mm 279.40mm",
    landscape: false,
    pageSizeMicrons: { width: 215_900, height: 279_400 },
    body:
      `<div class="sheet" style="width:215.90mm;height:279.40mm;${CENTRED}"><img src="p1.svg" style="width:190.48mm;height:269.40mm;"></div>` +
      `<div class="sheet" style="width:215.90mm;height:279.40mm;${CENTRED}"><img src="p2.svg" style="width:205.90mm;height:145.59mm;"></div>`,
  });
});

test("several pages per sheet and booklets keep their output exactly, also with mixed pages", () => {
  const image = (name: string) => `<img src="${name}" style="max-width:100%;max-height:100%;object-fit:contain;">`;
  const cell = (name = "") => `<div class="nup-cell" style="border:0.25mm solid #666;">${name && image(name)}</div>`;
  const half = (name = "") => `<div class="nup-cell" style="">${name && image(name)}</div>`;
  const tall =
    '<div class="sheet nup-sheet" style="width:210.00mm;height:297.00mm;grid-template-columns:repeat(1,1fr);grid-template-rows:repeat(2,1fr);">';
  assertUnchanged(layout([portrait(0), landscape(1), portrait(2)], { handling: "multiple" }), {
    page: "210.00mm 297.00mm",
    landscape: false,
    pageSizeMicrons: A4,
    body: `${tall}${cell("p1.svg")}${cell("p2.svg")}</div>${tall}${cell("p3.svg")}${cell()}</div>`,
  });
  assertUnchanged(layout([landscape(0), portrait(1)], { handling: "multiple", multipleOrder: "horizontalRev" }), {
    page: "297.00mm 210.00mm",
    landscape: true,
    pageSizeMicrons: A4,
    body:
      '<div class="sheet nup-sheet" style="width:297.00mm;height:210.00mm;grid-template-columns:repeat(2,1fr);grid-template-rows:repeat(1,1fr);">' +
      `${cell("p2.svg")}${cell("p1.svg")}</div>`,
  });
  const spread =
    '<div class="sheet nup-sheet" style="width:297.00mm;height:210.00mm;grid-template-columns:1fr 1fr;grid-template-rows:1fr;">';
  assertUnchanged(layout([portrait(0), landscape(1), portrait(2)], { handling: "booklet" }), {
    page: "297.00mm 210.00mm",
    landscape: true,
    pageSizeMicrons: A4,
    body: `${spread}${half()}${half("p1.svg")}</div>${spread}${half("p2.svg")}${half("p3.svg")}</div>`,
  });
});

test("leftovers of earlier prints are known by the new and the old folder name", () => {
  assert.equal(PRINT_FOLDER_PREFIX, "papyrus-print-");
  for (const name of ["papyrus-print-aB3xYz", "papiro-print-aB3xYz"]) assert.ok(isPrintFolder(name), name);
  for (const name of ["papyrus-html2pdf-aB3xYz", "my-papyrus-print-1", "papyrus-e2e-profile", ""]) {
    assert.ok(!isPrintFolder(name), name);
  }
});

test("an empty list of sheets does not fail, in any mode", () => {
  for (const handling of ["scale", "poster", "multiple", "booklet"] as const) {
    const job = layout([], { handling, choosePaperByPdfSize: true });
    assert.deepEqual(sheetsOf(job), [], handling);
    assert.deepEqual(job.pageSizeMicrons, A4, handling);
  }
});
