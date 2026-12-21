import { describe, expect, it } from 'vitest';
import { calculateLoanForm } from './loan-form';

describe('public loan inputs', () => {
  it('accepts Bangla digits and exact decimal rates', () => {
    const r = calculateLoanForm({ principal: '১০০', rate: '০', months: '৩' }, 'bn');
    expect(r).toMatchObject({
      ok: true,
      monthly: '৳৩৩.৩৪',
      finalPayment: '৳৩৩.৩২',
      total: '৳১০০.০০',
    });
  });
  it.each(['1e2', 'Infinity', '9.555', '100.01', '-1', '', '0x10'])(
    'rejects invalid rate %s',
    (rate) => {
      expect(calculateLoanForm({ principal: '100', rate, months: '3' }, 'en')).toMatchObject({
        ok: false,
        field: 'rate',
      });
    },
  );
  it.each(['0', '361', '3.5', '1e2', '0x10', ''])('rejects invalid term %s', (months) => {
    expect(calculateLoanForm({ principal: '100', rate: '9.5', months }, 'en')).toMatchObject({
      ok: false,
      field: 'months',
    });
  });
});
