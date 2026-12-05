// The one CSV cell writer of the exports (R9, FR6.9). Pure: no imports.

/** Starts with a character that makes a spreadsheet run the cell as a formula, spaces aside. */
const FORMULA_START = /^(?:[\t\r]|\s*[=+\-@])/;

/** A number and nothing else (`-12,50`, `+3`, `-1.234,56`, `-5%`): it cannot run as a formula. */
const PLAIN_NUMBER = /^[+-]?(?:\d+(?:[.,]\d+)*|[.,]\d+)%?$/;

/**
 * One cell of a `;`-separated CSV file. A cell that a spreadsheet would run as a formula gets a leading
 * `'`, so it is read as text; plain signed numbers stay numbers, so sums in exported tables still work.
 * The check reads the raw text, before line breaks are replaced and spaces trimmed.
 */
export function csvCell(raw: string): string {
  const text = raw.replace(/\r?\n/g, " ").trim();
  const isFormula = FORMULA_START.test(raw) && !PLAIN_NUMBER.test(text);
  const cell = isFormula ? `'${text}` : text;
  return /[;"\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}
