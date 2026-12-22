/**
 * CSV for exports and imports (RFC 4180). Writing: CRLF line endings. Every field is quoted and inner quotes
 * are doubled. Text that a spreadsheet would read as a formula (starting with =, +, -, @, tab
 * or carriage return) gets a leading apostrophe, so opening an export can never run one
 * (SECURITY.md: formula injection). Amounts are plain decimals; a negative one (`-20.00`) is
 * left as a number.
 */

const FORMULA_START = /^[=+\-@\t\r]/;
/** A plain decimal such as `-20.00`: a negative number, never a formula, so left as it is. */
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/** One field: quoted, quotes doubled, formula-looking text neutralized. */
export function csvField(value: string | null | undefined): string {
  let text = value ?? '';
  if (FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export const csvRow = (values: readonly (string | null | undefined)[]): string =>
  values.map(csvField).join(',');

/**
 * Minor units (poisha) as a plain decimal with two places: 125050n → "1250.50". Exact integer
 * arithmetic, ASCII digits, no symbol or grouping, so spreadsheets and the importer read it.
 */
export function decimal(minor: bigint): string {
  const negative = minor < 0n;
  const value = negative ? -minor : minor;
  const fraction = (value % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${value / 100n}.${fraction}`;
}

/** UTF-8 byte order mark: makes Excel read Bangla text correctly. */
export const CSV_BOM = '\uFEFF';

/** A file that can't be read as CSV at all. `row` is its spreadsheet row (header = 1). */
export class CsvSyntaxError extends Error {
  constructor(readonly row: number) {
    super(`Row ${row} has a quote that is never closed.`);
  }
}

export interface CsvRecord {
  /** The record's row in a spreadsheet, counting blank lines: the first record is row 1. */
  row: number;
  cells: string[];
}

/**
 * Read CSV text: quoted fields (which may hold commas and line breaks), doubled quotes, CRLF or
 * LF line endings, and a leading byte order mark. The separator is a comma, or a semicolon when
 * the first line has more semicolons than commas (Excel in some regions). Blank lines are
 * dropped but still counted, so row numbers match what a spreadsheet shows.
 */
export function parseCsv(input: string): CsvRecord[] {
  const text = input.startsWith(CSV_BOM) ? input.slice(1) : input;
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const count = (c: string) => firstLine.split(c).length - 1;
  const separator = count(';') > count(',') ? ';' : ',';

  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let field = '';
  let quoted = false;
  let row = 1;
  const endRecord = () => {
    cells.push(field);
    if (cells.length > 1 || cells[0]!.trim() !== '') records.push({ row, cells });
    cells = [];
    field = '';
    row++;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') {
        field += c;
      } else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
      }
    } else if (c === '"' && field === '') {
      quoted = true;
    } else if (c === separator) {
      cells.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRecord();
    } else {
      field += c;
    }
  }
  if (quoted) throw new CsvSyntaxError(row);
  if (field !== '' || cells.length) endRecord();
  return records;
}

/**
 * Undo the export's formula guard: "'=SUM(…)" back to "=SUM(…)". Only an apostrophe followed by
 * a character the guard protects is removed, so other text keeps its apostrophes.
 */
export const unguardFormula = (text: string): string =>
  text.startsWith("'") && FORMULA_START.test(text.slice(1)) ? text.slice(1) : text;
