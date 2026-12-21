import { monthRange, todayInDhaka } from './dates.js';

describe('monthRange', () => {
  it.each([
    ['2026-01', '2026-01-01', '2026-01-31', '2026-02-01'],
    ['2026-02', '2026-02-01', '2026-02-28', '2026-03-01'],
    ['2028-02', '2028-02-01', '2028-02-29', '2028-03-01'],
    ['2026-04', '2026-04-01', '2026-04-30', '2026-05-01'],
    ['2026-12', '2026-12-01', '2026-12-31', '2027-01-01'],
  ])('%s → %s … %s, next %s', (month, start, end, next) => {
    expect(monthRange(month)).toEqual({ start, end, next });
  });
});

describe('todayInDhaka', () => {
  it('uses the Asia/Dhaka calendar date (UTC+6)', () => {
    expect(todayInDhaka(new Date('2026-12-31T17:59:59Z'))).toBe('2026-12-31');
    expect(todayInDhaka(new Date('2026-12-31T18:00:00Z'))).toBe('2027-01-01');
  });
});
