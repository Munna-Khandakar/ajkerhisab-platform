import {
  cellsOf,
  classifyRows,
  columnsOf,
  fingerprint,
  matchCategory,
  parseImportDate,
  parseImportType,
  toImportRow,
  type CategoryRef,
  type Cells,
} from './import-rows.js';

const cat = (id: string, name: string, over: Partial<CategoryRef> = {}): CategoryRef => ({
  id,
  name,
  kind: 'expense',
  parentId: null,
  ledgerAccountId: `ledger-${id}`,
  archived: false,
  ...over,
});

const categories: CategoryRef[] = [
  cat('food', 'Food'),
  cat('fish', 'Fish', { parentId: 'food' }),
  cat('other-food', 'Other', { parentId: 'food' }),
  cat('transport', 'Transport'),
  cat('other-transport', 'Other', { parentId: 'transport' }),
  cat('rickshaw', 'Rickshaw', { parentId: 'transport', archived: true }),
  cat('salary', 'Salary', { kind: 'income' }),
  cat('old', 'Old job', { kind: 'income', archived: true }),
];

const row = (over: Partial<Cells> = {}): Cells => ({
  date: '2026-12-01',
  type: 'expense',
  amount_bdt: '120',
  category: 'Food',
  description: 'Tea',
  note: '',
  ...over,
});

const ctx = { today: '2026-12-21', categories, existing: new Map<string, string>() };
const one = (cells: Partial<Cells>) => classifyRows([{ rowNo: 2, cells: row(cells) }], ctx)[0]!;

describe('columnsOf', () => {
  it('finds columns in any order and case, and lists the missing required ones', () => {
    const { positions, missing } = columnsOf(['Description', 'AMOUNT BDT', 'date', 'x', 'Note']);
    expect(positions).toEqual({ description: 0, amount_bdt: 1, date: 2, note: 4 });
    expect(missing).toEqual(['type', 'category']);
  });

  it('reads the export file, whose extra columns are ignored', () => {
    const header =
      'date,type,amount_bdt,account,destination,category,splits,description,note,payee'.split(',');
    expect(columnsOf(header).missing).toEqual([]);
    const cells = cellsOf(
      ['2026-12-01', 'expense', '10.00', 'Cash', '', 'Food', '', 'Tea', 'hot'],
      columnsOf(header).positions,
    );
    expect(cells).toEqual(row({ amount_bdt: '10.00', note: 'hot' }));
  });

  it('treats missing cells as empty', () => {
    expect(cellsOf(['2026-12-01'], columnsOf(['date', 'type']).positions).type).toBe('');
  });
});

describe('parseImportDate', () => {
  it.each([
    ['2026-12-01', '2026-12-01'],
    ['2026-1-5', '2026-01-05'],
    ['21/12/2026', '2026-12-21'],
    ['1-2-2026', '2026-02-01'],
    ['21.12.2026', '2026-12-21'],
    ['২১/১২/২০২৬', '2026-12-21'],
    ['29/02/2024', '2024-02-29'],
  ])('reads %s', (text, iso) => expect(parseImportDate(text)).toBe(iso));

  it.each(['29/02/2026', '31/04/2026', '12/31/2026', '2026/12/01', '21/12-2026', 'today', ''])(
    'refuses %s',
    (text) => expect(parseImportDate(text)).toBeNull(),
  );
});

describe('parseImportType', () => {
  it('reads income and expense in any case, and Bangla', () => {
    expect(parseImportType(' Expense ')).toBe('expense');
    expect(parseImportType('INCOME')).toBe('income');
    expect(parseImportType('আয়')).toBe('income');
    // য় as one code point (U+09DF) or as য + nukta: the same word.
    expect(parseImportType('ব্য\u09DF')).toBe('expense');
    expect(parseImportType('ব্য\u09AF\u09BC')).toBe('expense');
    expect(parseImportType('খরচ')).toBe('expense');
  });

  it('refuses other kinds', () => {
    for (const t of ['transfer', 'refund', '', 'exp']) expect(parseImportType(t)).toBeNull();
  });
});

describe('matchCategory', () => {
  const id = (kind: 'income' | 'expense', text: string) => {
    const m = matchCategory(categories, kind, text);
    return 'category' in m ? m.category.id : m.error;
  };

  it('matches main categories and subcategories, ignoring case and spacing', () => {
    expect(id('expense', '  food ')).toBe('food');
    expect(id('expense', 'Fish')).toBe('fish');
    expect(id('expense', 'Food › Fish')).toBe('fish');
    expect(id('expense', 'food>other')).toBe('other-food');
    expect(id('income', 'SALARY')).toBe('salary');
  });

  it('reports unknown, ambiguous and archived categories', () => {
    expect(id('expense', 'Salary')).toBe('category_not_found');
    expect(id('expense', 'Food › Rickshaw')).toBe('category_not_found');
    expect(id('expense', 'Other')).toBe('category_ambiguous');
    expect(id('expense', 'Rickshaw')).toBe('category_archived');
    expect(id('income', 'Old job')).toBe('category_archived');
  });
});

describe('classifyRows', () => {
  it('turns a good row into a transaction in poisha', () => {
    const r = one({ amount_bdt: '৳1,250.50', category: 'Food › Fish', note: ' fresh ' });
    expect(r.status).toBe('ready');
    expect(r.transaction).toEqual({
      date: '2026-12-01',
      kind: 'expense',
      amount: 125050n,
      category: categories[1],
      description: 'Tea',
      note: 'fresh',
    });
    expect(toImportRow(r).transaction).toEqual({
      date: '2026-12-01',
      kind: 'expense',
      amount: '125050',
      categoryId: 'fish',
    });
  });

  it.each([
    [{ date: '' }, 'date_required', 'date'],
    [{ date: '32/01/2026' }, 'date_invalid', 'date'],
    [{ date: '2026-12-22' }, 'future_date', 'date'],
    [{ type: 'transfer' }, 'type_invalid', 'type'],
    [{ amount_bdt: ' ' }, 'amount_required', 'amount_bdt'],
    [{ amount_bdt: '-20' }, 'amount_invalid', 'amount_bdt'],
    [{ amount_bdt: '0' }, 'amount_invalid', 'amount_bdt'],
    [{ amount_bdt: '1.005' }, 'amount_invalid', 'amount_bdt'],
    [{ amount_bdt: 'abc' }, 'amount_invalid', 'amount_bdt'],
    [{ amount_bdt: '1000000000.01' }, 'amount_out_of_range', 'amount_bdt'],
    [{ category: '' }, 'category_required', 'category'],
    [{ category: 'Salary' }, 'category_not_found', 'category'],
    [{ description: '  ' }, 'description_required', 'description'],
    [{ description: 'x'.repeat(201) }, 'description_too_long', 'description'],
    [{ note: 'x'.repeat(1001) }, 'note_too_long', 'note'],
  ])('reports %o as %s', (cells, code, column) => {
    const r = toImportRow(one(cells as Partial<Cells>));
    expect(r.status).toBe('error');
    expect(r.error).toMatchObject({ code, column });
    expect(r.error!.message).toEqual(expect.any(String));
    expect(r.transaction).toBeNull();
  });

  it('reports only the first problem, left to right', () => {
    expect(one({ date: 'x', amount_bdt: 'y', category: '' }).error!.code).toBe('date_invalid');
  });

  it('accepts the largest amount and today', () => {
    expect(one({ amount_bdt: '1,000,000,000', date: '2026-12-21' }).status).toBe('ready');
  });

  it('undoes the export formula guard in descriptions and notes', () => {
    const r = one({ description: "'=SUM(A1)", note: "'+880" });
    expect(r.transaction).toMatchObject({ description: '=SUM(A1)', note: '+880' });
  });

  it('flags duplicates of posted transactions and of earlier rows', () => {
    const existing = new Map([[fingerprint('2026-12-01', 'expense', 12000n, 'tea'), 'tx-1']]);
    const rows = [
      { rowNo: 2, cells: row({ description: ' TEA ' }) },
      { rowNo: 3, cells: row({ description: 'Lunch', amount_bdt: '250' }) },
      { rowNo: 4, cells: row({ description: 'lunch', amount_bdt: '250.00' }) },
      { rowNo: 5, cells: row({ description: 'Lunch', amount_bdt: '251' }) },
      { rowNo: 6, cells: row({ description: 'Lunch', type: 'income', category: 'Salary' }) },
    ];
    const out = classifyRows(rows, { ...ctx, existing });
    expect(out.map((r) => [r.status, r.duplicateOf])).toEqual([
      ['duplicate', { transactionId: 'tx-1', rowNo: null }],
      ['ready', null],
      ['duplicate', { transactionId: null, rowNo: 3 }],
      ['ready', null],
      ['ready', null],
    ]);
    expect(out[1]!.fingerprint).toBe(out[2]!.fingerprint);
  });
});
