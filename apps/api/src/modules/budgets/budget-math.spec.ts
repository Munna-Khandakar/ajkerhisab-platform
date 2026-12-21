import { shiftMonth } from '../../common/dates.js';
import { budgetFigures, editableMonthError, spendingByCategory } from './budget-math.js';

describe('budget math', () => {
  it('shifts months across year boundaries', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 12)).toBe('2027-12');
    expect(shiftMonth('2026-03', -27)).toBe('2023-12');
  });

  it('allows the current month up to 12 months ahead', () => {
    expect(editableMonthError('2026-12', '2026-12')).toBeNull();
    expect(editableMonthError('2027-12', '2026-12')).toBeNull();
    expect(editableMonthError('2028-01', '2026-12')).toBe('month_too_far');
    expect(editableMonthError('2026-11', '2026-12')).toBe('month_in_past');
  });

  it('computes remaining, a floored percentage and overspending exactly', () => {
    expect(budgetFigures(100000n, 25000n)).toEqual({
      remaining: 75000n,
      percentUsed: 25,
      over: false,
    });
    // 99.99% is not yet 100%.
    expect(budgetFigures(10000n, 9999n).percentUsed).toBe(99);
    expect(budgetFigures(10000n, 10000n)).toEqual({ remaining: 0n, percentUsed: 100, over: false });
    expect(budgetFigures(10000n, 15001n)).toEqual({
      remaining: -5001n,
      percentUsed: 150,
      over: true,
    });
    // Refunds larger than spending: nothing used, more left than the limit.
    expect(budgetFigures(10000n, -500n)).toEqual({
      remaining: 10500n,
      percentUsed: 0,
      over: false,
    });
    // Beyond Number's safe integers the arithmetic stays exact.
    expect(budgetFigures(100_000_000_000n, 99_999_999_999n).percentUsed).toBe(99);
    expect(() => budgetFigures(0n, 1n)).toThrow(RangeError);
  });

  it('adds subcategory spending to its main category', () => {
    const spending = spendingByCategory(
      [
        { id: 'food', parentId: null, ledgerAccountId: 'L-food' },
        { id: 'restaurants', parentId: 'food', ledgerAccountId: 'L-rest' },
        { id: 'transport', parentId: null, ledgerAccountId: 'L-trans' },
      ],
      new Map([
        ['L-food', 1000n],
        ['L-rest', 250n],
        ['L-other', 99n],
      ]),
    );
    expect(spending.get('food')).toBe(1250n);
    expect(spending.get('restaurants')).toBe(250n);
    expect(spending.get('transport')).toBe(0n);
  });
});
