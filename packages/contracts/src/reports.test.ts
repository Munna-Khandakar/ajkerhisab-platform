import { describe, expect, it } from 'vitest';
import { reportMonthCount, reportRangeSchema, spendingReportQuerySchema } from './reports.js';

describe('report ranges', () => {
  it('counts months inclusively across years', () => {
    expect(reportMonthCount('2025-07', '2025-07')).toBe(1);
    expect(reportMonthCount('2025-07', '2026-06')).toBe(12);
    expect(reportMonthCount('2024-01', '2025-12')).toBe(24);
  });

  it('accepts up to 24 months in order', () => {
    expect(reportRangeSchema.safeParse({ from: '2024-01', to: '2025-12' }).success).toBe(true);
    expect(reportRangeSchema.safeParse({ from: '2023-12', to: '2025-12' }).success).toBe(false);
    expect(reportRangeSchema.safeParse({ from: '2025-08', to: '2025-07' }).success).toBe(false);
    expect(reportRangeSchema.safeParse({ from: '2025-7', to: '2025-08' }).success).toBe(false);
  });

  it('defaults spending to expenses', () => {
    expect(spendingReportQuerySchema.parse({ from: '2025-07', to: '2025-07' }).kind).toBe(
      'expense',
    );
    expect(
      spendingReportQuerySchema.safeParse({ from: '2025-07', to: '2025-07', kind: 'transfer' })
        .success,
    ).toBe(false);
  });
});
