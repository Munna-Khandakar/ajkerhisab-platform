import { billFigures } from './bill-math.js';

const base = {
  amount: 120_000n,
  paid: 0n,
  dueDate: '2026-12-24',
  closed: false,
  today: '2026-12-22',
};

describe('bill figures', () => {
  it('derives status: closed › paid › overdue › partial › upcoming', () => {
    expect(billFigures(base)).toEqual({ status: 'upcoming', outstanding: 120_000n, dueSoon: true });
    expect(billFigures({ ...base, paid: 20_000n })).toMatchObject({
      status: 'partial',
      outstanding: 100_000n,
    });
    expect(billFigures({ ...base, paid: 20_000n, dueDate: '2026-12-21' })).toMatchObject({
      status: 'overdue',
      outstanding: 100_000n,
      dueSoon: true,
    });
    expect(billFigures({ ...base, paid: 120_000n, dueDate: '2026-12-01' })).toEqual({
      status: 'paid',
      outstanding: 0n,
      dueSoon: false,
    });
    expect(billFigures({ ...base, paid: 20_000n, closed: true })).toEqual({
      status: 'closed',
      outstanding: 0n,
      dueSoon: false,
    });
  });

  it('counts a bill as due soon within seven days, today included', () => {
    expect(billFigures({ ...base, dueDate: '2026-12-28' }).dueSoon).toBe(true);
    expect(billFigures({ ...base, dueDate: '2026-12-29' }).dueSoon).toBe(false);
    expect(billFigures({ ...base, dueDate: '2026-12-22' }).dueSoon).toBe(true);
  });
});
