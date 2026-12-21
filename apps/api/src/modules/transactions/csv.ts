/**
 * CSV writing for exports (RFC 4180, CRLF line endings). Every field is quoted and inner quotes
 * are doubled. Text that a spreadsheet would read as a formula (starting with =, +, -, @, tab
 * or carriage return) gets a leading apostrophe, so opening an export can never run one
 * (SECURITY.md: formula injection). Amounts are plain decimals and never start with those.
 */

const FORMULA_START = /^[=+\-@\t\r]/;

/** One field: quoted, quotes doubled, formula-looking text neutralized. */
export function csvField(value: string | null | undefined): string {
  let text = value ?? '';
  if (FORMULA_START.test(text)) text = `'${text}`;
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
