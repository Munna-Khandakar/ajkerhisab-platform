import { describe, expect, it } from 'vitest';
import { calculateSavingsPlan } from './savings-form';

describe('calculateSavingsPlan', () => {
  it('computes the monthly amount', () => {
    expect(calculateSavingsPlan({ target: '1,20,000', saved: '', months: '12' })).toEqual({
      ok: true,
      monthly: '৳10,000.00',
      remaining: '৳1,20,000.00',
      months: 12,
    });
  });

  it('accepts Bangla digits and formats in Bangla', () => {
    const r = calculateSavingsPlan({ target: '১০০', saved: '০', months: '৩' }, 'bn');
    expect(r).toMatchObject({ ok: true, monthly: '৳৩৩.৩৪' });
  });

  it.each([
    [{ target: '', saved: '', months: '12' }, 'target'],
    [{ target: '100', saved: '-5', months: '12' }, 'saved'],
    [{ target: '100', saved: '', months: '0' }, 'months'],
    [{ target: '100', saved: '', months: '1.5' }, 'months'],
  ])('reports the invalid field', (input, field) => {
    expect(calculateSavingsPlan(input)).toMatchObject({ ok: false, field });
  });
});
