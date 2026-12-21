import { describe, expect, it } from 'vitest';
import {
  commitImportSchema,
  importColumns,
  importPreviewQuerySchema,
  importRequiredColumns,
  importRowSchema,
  MAX_IMPORT_ROWS,
} from './imports.js';

const id = '7d0c5b1e-3c1a-4a51-9b9e-2f1c2b3a4d5e';

describe('CSV import contracts', () => {
  it('requires the documented columns and reads note when present', () => {
    expect(importRequiredColumns).toEqual([
      'date',
      'type',
      'amount_bdt',
      'category',
      'description',
    ]);
    expect(importColumns).toContain('note');
  });

  it('takes an account and an optional file name for the preview', () => {
    expect(importPreviewQuerySchema.parse({ accountId: id, fileName: ' march.csv ' })).toEqual({
      accountId: id,
      fileName: 'march.csv',
    });
    expect(importPreviewQuerySchema.safeParse({}).success).toBe(false);
    expect(importPreviewQuerySchema.safeParse({ accountId: id, fileName: '' }).success).toBe(false);
  });

  it('keeps duplicates by row number, each once', () => {
    expect(commitImportSchema.parse({})).toEqual({ includeDuplicates: [] });
    expect(commitImportSchema.parse({ includeDuplicates: [5, 2] }).includeDuplicates).toEqual([
      5, 2,
    ]);
    for (const includeDuplicates of [
      [1],
      [2, 2],
      [2.5],
      Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => i + 2),
    ]) {
      expect(commitImportSchema.safeParse({ includeDuplicates }).success).toBe(false);
    }
  });

  it('describes a row with its cells, its transaction or its error', () => {
    const cells = {
      date: '2026-12-01',
      type: 'expense',
      amount_bdt: '10',
      category: 'Food',
      description: 'Tea',
      note: '',
    };
    expect(
      importRowSchema.safeParse({
        rowNo: 2,
        status: 'ready',
        cells,
        transaction: { date: '2026-12-01', kind: 'expense', amount: '1000', categoryId: id },
        error: null,
        duplicateOf: null,
      }).success,
    ).toBe(true);
    expect(
      importRowSchema.safeParse({
        rowNo: 3,
        status: 'error',
        cells,
        transaction: null,
        error: { code: 'not_a_code', column: 'date', message: 'x' },
        duplicateOf: null,
      }).success,
    ).toBe(false);
  });
});
