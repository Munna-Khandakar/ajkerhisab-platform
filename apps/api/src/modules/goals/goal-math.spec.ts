import { addDays, monthsBetween, shiftMonth } from '../../common/dates.js';
import { canMoveGoal, goalFigures, withdrawableOn } from './goal-math.js';

const base = { target: 100_000n, saved: 0n, recentNet: 0n, targetDate: null, today: '2026-12-22' };

describe('goal math', () => {
  it('does calendar arithmetic across years', () => {
    expect(shiftMonth('2026-12', 3)).toBe('2027-03');
    expect(monthsBetween('2026-12', '2027-03')).toBe(3);
    expect(monthsBetween('2027-03', '2026-12')).toBe(-3);
    expect(addDays('2026-12-22', -89)).toBe('2026-09-24');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('computes progress with a floored percentage', () => {
    expect(goalFigures({ ...base, saved: 33_333n })).toMatchObject({
      remaining: 66_667n,
      percent: 33,
      reached: false,
    });
    expect(goalFigures({ ...base, saved: 99_999n }).percent).toBe(99);
    expect(goalFigures({ ...base, saved: 150_000n })).toMatchObject({
      remaining: 0n,
      percent: 150,
      reached: true,
      estimatedMonth: null,
      neededPerMonth: null,
    });
  });

  it('estimates completion from the last 90 days, rounding the pace down and months up', () => {
    // 30,001 over 90 days → 10,000 a month (rounded down); 50,000 left → 5 months, this month
    // (December) the first: December to April.
    const f = goalFigures({ ...base, saved: 50_000n, recentNet: 30_001n });
    expect(f.monthlyPace).toBe(10_000n);
    expect(f.estimatedMonth).toBe('2027-04');
    // 50,000 left at 9,999 a month → 6 months (rounded up).
    expect(goalFigures({ ...base, saved: 50_000n, recentNet: 29_997n }).estimatedMonth).toBe(
      '2027-05',
    );
    // No pace, a withdrawal-heavy pace, or a pace of a few poisha: no estimate.
    expect(goalFigures({ ...base, recentNet: 0n })).toMatchObject({
      monthlyPace: null,
      estimatedMonth: null,
    });
    expect(goalFigures({ ...base, recentNet: -500n }).monthlyPace).toBeNull();
    expect(goalFigures({ ...base, recentNet: 2n }).monthlyPace).toBeNull();
    expect(
      goalFigures({ ...base, target: 100_000_000_000n, recentNet: 3n }).estimatedMonth,
    ).toBeNull();
  });

  it('agrees with "needed per month": a pace equal to it reaches the target in the target month', () => {
    // 1,00,000 by March, from December: 4 months, 25,000 a month. A pace of 25,000 → March.
    const f = goalFigures({ ...base, recentNet: 75_000n, targetDate: '2027-03-31' });
    expect(f.neededPerMonth).toBe(25_000n);
    expect(f.monthlyPace).toBe(25_000n);
    expect(f.estimatedMonth).toBe('2027-03');
  });

  it('spreads what is left over the months to the target date, this month included', () => {
    expect(goalFigures({ ...base, targetDate: '2026-12-31' }).neededPerMonth).toBe(100_000n);
    expect(goalFigures({ ...base, targetDate: '2027-02-01' }).neededPerMonth).toBe(33_334n);
    expect(goalFigures({ ...base, targetDate: '2026-12-22' }).overdue).toBe(false);
    expect(goalFigures({ ...base, targetDate: '2026-12-21' })).toMatchObject({
      overdue: true,
      neededPerMonth: null,
    });
    expect(goalFigures({ ...base, saved: 100_000n, targetDate: '2026-01-01' }).overdue).toBe(false);
  });

  it('allows only the lifecycle moves the user can make', () => {
    expect(canMoveGoal('active', 'completed')).toBe(true);
    expect(canMoveGoal('completed', 'active')).toBe(true);
    expect(canMoveGoal('completed', 'archived')).toBe(true);
    expect(canMoveGoal('archived', 'active')).toBe(true);
    expect(canMoveGoal('archived', 'completed')).toBe(false);
    expect(canMoveGoal('active', 'active')).toBe(true);
  });
});

describe('withdrawableOn', () => {
  const rows = [
    { amount: 100_000n, date: '2026-12-05' },
    { amount: 50_000n, date: '2026-12-10' },
    { amount: -120_000n, date: '2026-12-12' },
  ];

  it('is nothing before the first saving', () => {
    expect(withdrawableOn(rows, '2026-11-20')).toBe(0n);
  });

  it('is what was saved by that day, less what later withdrawals need', () => {
    // 5 Dec: ৳1,000 saved, but 12 Dec leaves only ৳300 after 10 Dec's ৳500.
    expect(withdrawableOn(rows, '2026-12-05')).toBe(30_000n);
    expect(withdrawableOn(rows, '2026-12-11')).toBe(30_000n);
    expect(withdrawableOn(rows, '2026-12-20')).toBe(30_000n);
    expect(withdrawableOn([], '2026-12-20')).toBe(0n);
  });
});
