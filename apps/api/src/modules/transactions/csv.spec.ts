import { CsvSyntaxError, csvField, csvRow, decimal, parseCsv, unguardFormula } from './csv.js';

describe('csvField', () => {
  it('quotes every field and doubles inner quotes', () => {
    expect(csvField('Weekly bazar')).toBe('"Weekly bazar"');
    expect(csvField('Said "hi", left')).toBe('"Said ""hi"", left"');
    expect(csvField('two\nlines')).toBe('"two\nlines"');
    expect(csvField(null)).toBe('""');
    expect(csvField('বাজার')).toBe('"বাজার"');
  });

  it.each(['=1+1', '+8801700000000', '-5% discount', '@SUM(A1)', '\tcmd', '\rcmd'])(
    'neutralizes formula-looking text: %j',
    (text) => {
      expect(csvField(text)).toBe(`"'${text.replace(/"/g, '""')}"`);
    },
  );

  it('leaves text that merely contains those characters alone', () => {
    expect(csvField('a=b')).toBe('"a=b"');
    expect(csvField('Bill 5-6')).toBe('"Bill 5-6"');
  });

  it('neutralizes a formula even when it carries quotes', () => {
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });

  it('leaves a negative amount as a number, but not a formula that starts like one', () => {
    expect(csvField('-20.00')).toBe('"-20.00"');
    expect(csvField('-170')).toBe('"-170"');
    expect(csvField('-2+3')).toBe(`"'-2+3"`);
    expect(csvField('-1.5e3')).toBe(`"'-1.5e3"`);
  });
});

describe('csvRow', () => {
  it('joins fields with commas', () => {
    expect(csvRow(['2026-12-01', 'expense', '1250.50', null])).toBe(
      '"2026-12-01","expense","1250.50",""',
    );
  });
});

describe('decimal', () => {
  it.each([
    [0n, '0.00'],
    [5n, '0.05'],
    [125050n, '1250.50'],
    [100000000000n, '1000000000.00'],
    [-305n, '-3.05'],
  ])('%s poisha → %s', (minor, text) => {
    expect(decimal(minor)).toBe(text);
  });
});

describe('parseCsv', () => {
  const cells = (text: string) => parseCsv(text).map((r) => r.cells);

  it('reads quoted fields, doubled quotes, commas and line breaks inside quotes', () => {
    expect(cells('a,b,c\r\n"x, y","say ""hi""","two\nlines"\r\n')).toEqual([
      ['a', 'b', 'c'],
      ['x, y', 'say "hi"', 'two\nlines'],
    ]);
  });

  it('accepts LF, CRLF and a missing final line break, and drops the byte order mark', () => {
    expect(cells('\uFEFFdate,type\n2026-01-01,expense')).toEqual([
      ['date', 'type'],
      ['2026-01-01', 'expense'],
    ]);
    expect(cells('a\r\nb\r\n')).toEqual([['a'], ['b']]);
  });

  it('keeps empty fields and numbers rows as a spreadsheet does, skipping blank lines', () => {
    const records = parseCsv('h1,h2\n\n1,\n,2\n   \n"",""\n');
    expect(records).toEqual([
      { row: 1, cells: ['h1', 'h2'] },
      { row: 3, cells: ['1', ''] },
      { row: 4, cells: ['', '2'] },
      { row: 6, cells: ['', ''] },
    ]);
  });

  it('counts a quoted line break as one row', () => {
    expect(parseCsv('h\n"a\nb"\nc').map((r) => r.row)).toEqual([1, 2, 3]);
  });

  it('switches to semicolons when the header uses them', () => {
    expect(cells('date;amount_bdt\n2026-01-01;"1,250.50"')).toEqual([
      ['date', 'amount_bdt'],
      ['2026-01-01', '1,250.50'],
    ]);
  });

  it('keeps Bangla text and a quote inside an unquoted field', () => {
    expect(cells('ঈদের বাজার,5" pipe')).toEqual([['ঈদের বাজার', '5" pipe']]);
  });

  it('refuses a quote that is never closed, naming its row', () => {
    expect(() => parseCsv('h\nok\n"broken,1\nmore')).toThrow(CsvSyntaxError);
    try {
      parseCsv('h\nok\n"broken,1\nmore');
    } catch (e) {
      expect((e as CsvSyntaxError).row).toBe(3);
    }
  });

  it('reads back what the export writes', () => {
    const values = ['=1+1', 'a "b", c', 'ঈদ', '', 'line\nbreak'];
    const [record] = parseCsv(csvRow(values) + '\r\n');
    expect(record!.cells.map(unguardFormula)).toEqual(values);
  });
});

describe('unguardFormula', () => {
  it('removes only the apostrophe the export adds', () => {
    expect(unguardFormula("'=SUM(A1)")).toBe('=SUM(A1)');
    expect(unguardFormula("'+880")).toBe('+880');
    expect(unguardFormula("'tis the season")).toBe("'tis the season");
    expect(unguardFormula("Rahim's tea")).toBe("Rahim's tea");
  });
});
