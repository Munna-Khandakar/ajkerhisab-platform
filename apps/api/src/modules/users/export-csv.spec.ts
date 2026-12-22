import { strFromU8, strToU8, unzipSync } from 'fflate';
import { parseCsv } from '../transactions/csv.js';
import { buildCsvZip, exportCsvFiles, type ExportData } from './export-csv.js';

const WS_A = '00000000-0000-4000-8000-00000000000a';
const WS_B = '00000000-0000-4000-8000-00000000000b';

function workspace(id: string, entries: unknown[] = []) {
  return {
    id,
    type: 'personal',
    name: 'Rahim’s money',
    role: 'owner',
    baseCurrency: 'BDT',
    timeZone: 'Asia/Dhaka',
    settings: { objectives: ['track'] },
    createdAt: new Date('2026-12-01T04:00:00Z'),
    dashboardLayout: null,
    notificationReads: [{ key: 'bill_due:x', readAt: new Date('2026-12-20T00:00:00Z') }],
    ledger: { accounts: [], groups: [], entries, categories: [], payees: [], tags: [] },
    planning: {
      budgets: [
        { id: 'b1', month: '2026-12', categoryId: null, limit: '1500050', currency: 'BDT' },
      ],
      goals: [
        {
          id: 'g1',
          name: 'Eid',
          target: '-1',
          allocations: [{ amount: '250000', date: '2026-12-02', note: null, createdAt: null }],
        },
      ],
      reconciliations: [],
      recurring: [],
      bills: [],
      debts: [{ id: 'd1', entryIds: ['e1', 'e2'] }],
      taxScenarios: [
        {
          id: 't1',
          name: 'Bonus year',
          incomeYear: '2026-27',
          ruleVersion: 'bd-individual-finance-act-2026-v1',
          inputs: { source: 'typed', typedIncome: '70000000' },
          createdAt: new Date('2026-12-22T00:00:00Z'),
          updatedAt: new Date('2026-12-22T00:00:00Z'),
        },
      ],
    },
  };
}

function data(workspaces: unknown[]): ExportData {
  return {
    format: 'ajkerhisab-export',
    version: 1,
    exportedAt: '2026-12-22T10:00:00.000Z',
    profile: {
      id: 'u1',
      name: '=HYPERLINK("http://x")',
      email: 'rahim@example.test',
      emailVerified: true,
      image: null,
      locale: 'bn',
      theme: 'system',
      onboarded: true,
      createdAt: '2026-12-01T04:00:00.000Z',
    },
    signInMethods: [],
    sessions: [],
    featureInterests: [],
    activity: [],
    workspaces,
  } as unknown as ExportData;
}

/** A file as rows of cells, without the byte order mark. */
const read = (text: string) => parseCsv(text).map((r) => r.cells);

const entry = {
  id: 'e1',
  date: '2026-12-02',
  kind: 'expense',
  status: 'posted',
  currency: 'BDT',
  description: 'বাজার, "fresh"',
  note: null,
  payeeId: null,
  tagIds: ['t1', 't2'],
  source: 'manual',
  reversesEntryId: null,
  refundOfEntryId: null,
  replacesEntryId: null,
  createdAt: new Date('2026-12-02T05:00:00Z'),
  lines: [
    { lineNo: 1, accountId: 'food', amount: '50025', memo: null },
    { lineNo: 2, accountId: 'cash', amount: '-50025', memo: null },
  ],
};

describe('CSV export', () => {
  it('keeps a tax scenario’s inputs as one JSON cell', () => {
    const csv = exportCsvFiles(data([workspace(WS_A)]))['tax_scenarios.csv']!;
    expect(csv).toContain('Bonus year');
    expect(csv).toContain('"{""source"":""typed"",""typedIncome"":""70000000""}"');
  });

  it('writes one UTF-8 file per kind of record, each with a header even when empty', () => {
    const files = exportCsvFiles(data([workspace(WS_A)]));
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        'profile.csv',
        'accounts.csv',
        'transactions.csv',
        'transaction_lines.csv',
        'budgets.csv',
        'goals.csv',
        'goal_allocations.csv',
        'recurring.csv',
        'bills.csv',
        'debts.csv',
        'debt_entries.csv',
        'notification_reads.csv',
        'tax_scenarios.csv',
      ]),
    );
    for (const text of Object.values(files)) {
      expect(text.startsWith('\uFEFF')).toBe(true);
      expect(text.endsWith('\r\n')).toBe(true);
    }
    expect(read(files['payees.csv']!)).toEqual([
      ['workspace_id', 'id', 'name', 'kind', 'archived_at', 'created_at'],
    ]);
  });

  it('gives every amount in taka and as exact poisha, and keeps text, lists and dates intact', () => {
    const files = exportCsvFiles(data([workspace(WS_A, [entry])]));
    expect(read(files['budgets.csv']!)).toEqual([
      ['workspace_id', 'id', 'month', 'category_id', 'limit', 'limit_minor', 'currency'],
      [WS_A, 'b1', '2026-12', '', '15000.50', '1500050', 'BDT'],
    ]);
    expect(read(files['goals.csv']!)[1]!.slice(3, 5)).toEqual(['-0.01', '-1']);
    expect(read(files['transaction_lines.csv']!)).toEqual([
      ['workspace_id', 'entry_id', 'line_no', 'account_id', 'amount', 'amount_minor', 'memo'],
      [WS_A, 'e1', '1', 'food', '500.25', '50025', ''],
      [WS_A, 'e1', '2', 'cash', '-500.25', '-50025', ''],
    ]);
    const [header, row] = read(files['transactions.csv']!);
    const col = (name: string) => row![header!.indexOf(name)];
    expect(col('description')).toBe('বাজার, "fresh"');
    expect(col('tag_ids')).toBe('t1;t2');
    expect(col('created_at')).toBe('2026-12-02T05:00:00.000Z');
    expect(read(files['workspaces.csv']!)[1]).toContain('{"objectives":["track"]}');
    expect(read(files['debt_entries.csv']!).slice(1)).toEqual([
      [WS_A, 'd1', 'e1'],
      [WS_A, 'd1', 'e2'],
    ]);
  });

  it('neutralizes text a spreadsheet would run as a formula', () => {
    const files = exportCsvFiles(data([]));
    expect(read(files['profile.csv']!)[1]![1]).toBe(`'=HYPERLINK("http://x")`);
  });

  it('puts every workspace in the same file, marked by workspace_id', () => {
    const files = exportCsvFiles(data([workspace(WS_A), workspace(WS_B)]));
    expect(
      read(files['notification_reads.csv']!)
        .slice(1)
        .map((r) => r[0]),
    ).toEqual([WS_A, WS_B]);
  });

  it('zips the files with a README', () => {
    const d = data([workspace(WS_A, [entry])]);
    const unzipped = unzipSync(buildCsvZip(d));
    expect(Object.keys(unzipped).sort()).toEqual(
      ['README.txt', ...Object.keys(exportCsvFiles(d))].sort(),
    );
    // Compared as bytes: decoding to text would drop the byte order mark.
    expect(unzipped['transaction_lines.csv']).toEqual(
      strToU8(exportCsvFiles(d)['transaction_lines.csv']!),
    );
    expect(strFromU8(unzipped['README.txt']!)).toContain('poisha');
  });
});
