// CSV cells that a spreadsheet would run as formulas are neutralised, in both CSV exports (R9, FR6.9).
// node --test test/csv.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCsv } from "../src/engine/tables.ts";
import { formatCommentsCsv } from "../src/engine/comment-summary.ts";
import type { CommentSummaryItem, TextBlock, TextChar } from "../src/engine/types.ts";
import { csvCell } from "../src/shared/csv.ts";

/** One line of page text at height `y`, each cell 100 points to the right of the one before. */
function pageWithRows(rows: string[][]): TextBlock[] {
  return rows.map((cells, rowIndex) => {
    const y = 100 + rowIndex * 30;
    const chars: TextChar[] = cells.flatMap((cell, column) =>
      [...cell].map((c, index): TextChar => {
        const x = 50 + column * 100 + index * 5;
        return { c, quad: [x, y - 10, x + 5, y - 10, x, y, x + 5, y] };
      }),
    );
    const bbox: [number, number, number, number] = [50, y - 10, 50 + cells.length * 100, y];
    return {
      bbox,
      lines: [{ bbox, text: cells.join(" "), font: "Helvetica", size: 10, color: [0, 0, 0], origin: [50, y], chars }],
    };
  });
}

/** The rows of the table export of one page. */
function tableRows(rows: string[][]): string[] {
  return buildCsv([pageWithRows(rows)])
    .trimEnd()
    .split("\r\n");
}

/** The comment cell (the last one) of the comment export of one comment. */
function commentCell(contents: string): string {
  const item: CommentSummaryItem = {
    page: 0,
    pageLabel: "1",
    kind: "Text",
    author: "Ana",
    contents,
    quote: "",
    color: [],
  };
  const csv = formatCommentsCsv([item]);
  const row = csv.slice(csv.indexOf("\r\n") + 2, -2);
  const before = "1;Nota;Ana;;";
  assert.ok(row.startsWith(before), `unexpected row: ${row}`);
  return row.slice(before.length);
}

test("cells a spreadsheet would run as formulas are neutralised in both exports (R9)", () => {
  const dangerous = ["=1+1", "+cmd", "-cmd", "@SUM(A1)"];
  assert.deepEqual(
    tableRows([["Nome", "Valor"], ...dangerous.map((cell) => ["item", cell])]),
    ["Nome;Valor", "item;'=1+1", "item;'+cmd", "item;'-cmd", "item;'@SUM(A1)"],
    "table export",
  );
  for (const cell of dangerous) assert.equal(commentCell(cell), `'${cell}`, `comment export of ${cell}`);
  assert.equal(commentCell("\t=1+1"), "'=1+1", "a tab before the formula");
  assert.equal(commentCell("\rtext"), "'text", "a leading carriage return");
});

test("spaces or a line break before the first character do not hide a formula", () => {
  for (const raw of ["   =1+1", " \t=1+1", " =1+1", "\n=1+1", "\r\n=1+1"]) {
    assert.equal(commentCell(raw), "'=1+1", JSON.stringify(raw));
  }
  assert.equal(commentCell("a\n=1+1"), "a =1+1", "a formula on a later line is not at the start of the cell");
});

test("an expression that starts like a number is neutralised", () => {
  for (const cell of ["-1+cmd|' /C calc'!A0", "+1-HYPERLINK(1)", "-12,50-A1", "-1e5+A1", "-", "+3 items", "-5%+A1"]) {
    assert.equal(csvCell(cell), `'${cell}`, cell);
  }
  // Both exports' way in: the text gets there through the same cell writer.
  assert.deepEqual(tableRows([["Nome", "-1+cmd"]]), ["Nome;'-1+cmd"]);
  assert.equal(commentCell("-1+cmd"), "'-1+cmd");
});

test("plain signed numbers stay numbers", () => {
  const numbers = ["-12,50", "+3", "-1.234,56", "-0.5", "-,5", "-5%", "12", "0"];
  for (const number of numbers) {
    assert.equal(csvCell(number), number);
    assert.equal(commentCell(number), number);
  }
  assert.deepEqual(tableRows([["Saldo", "-12,50"]]), ["Saldo;-12,50"]);
});

test("quotes and separators are escaped, and a neutralised cell is quoted when it needs to be", () => {
  assert.equal(csvCell("a;b"), '"a;b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=HYPERLINK("x";"y")'), `"'=HYPERLINK(""x"";""y"")"`);
  assert.equal(csvCell("=A1\r+B1"), '"\'=A1\r+B1"', "a lone carriage return inside the text stays quoted");
  assert.deepEqual(tableRows([["a;b", '="x"']]), ['"a;b";"\'=""x"""']);
});

test("ordinary text is unchanged", () => {
  for (const text of ["", "Relatório mensal", "a=b", "e-mail@site.com", "1+1", "'quoted'", "2024-01-31", "(–5)"]) {
    assert.equal(csvCell(text), text);
  }
  assert.equal(csvCell("  two\r\nlines  "), "two lines");
  assert.deepEqual(tableRows([["Nome", "a=b"]]), ["Nome;a=b"]);
});
