import { debtFigures } from './debt-math.js';

const base = {
  outstanding: 500_000n,
  dueDate: '2027-01-15',
  cancelled: false,
  today: '2026-12-22',
};

describe('debt status', () => {
  it('is cancelled, settled, overdue or open, in that order', () => {
    expect(debtFigures(base)).toBe('open');
    expect(debtFigures({ ...base, dueDate: null })).toBe('open');
    expect(debtFigures({ ...base, dueDate: '2026-12-22' })).toBe('open');
    expect(debtFigures({ ...base, dueDate: '2026-12-21' })).toBe('overdue');
    expect(debtFigures({ ...base, dueDate: '2026-12-21', outstanding: 0n })).toBe('settled');
    expect(debtFigures({ ...base, outstanding: 0n, cancelled: true })).toBe('cancelled');
  });
});
