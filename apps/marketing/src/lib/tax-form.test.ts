import { describe, expect, it } from 'vitest';
import { calculateTaxForm, taxAdviceNotice, type TaxFormInput } from './tax-form';

const form: TaxFormInput = {
  incomeYear: '2026-27',
  category: 'general',
  income: '৭০০০০০',
  eligibleDependants: '০',
  firstTime: false,
  rebate: '',
  surcharge: '',
  paid: '',
  ordinaryIncomeConfirmed: true,
};
describe('public tax inputs', () => {
  it('accepts Bangla input and maps the assessment year', () => {
    expect(calculateTaxForm(form, 'bn')).toMatchObject({
      ok: true,
      assessmentYear: '2027-28',
      remaining: '৳৩০,০০০.০০',
    });
  });
  it('requires confirmation of the supported tax circumstances', () => {
    expect(calculateTaxForm({ ...form, ordinaryIncomeConfirmed: false }, 'en')).toMatchObject({
      ok: false,
      field: 'ordinaryIncomeConfirmed',
    });
  });
  it.each([
    ['income', '-1'],
    ['income', ''],
    ['incomeYear', '2027-28'],
    ['category', 'company'],
    ['eligibleDependants', '21'],
    ['eligibleDependants', '1e1'],
    ['eligibleDependants', '1.5'],
    ['paid', '-1'],
    ['rebate', '30001'],
    ['surcharge', 'NaN'],
  ])('rejects invalid %s', (key, value) => {
    expect(calculateTaxForm({ ...form, [key]: value }, 'en')).toMatchObject({
      ok: false,
      field: key,
    });
  });
  it('keeps excess payments separate from remaining liability', () => {
    expect(calculateTaxForm({ ...form, paid: '40000' }, 'en')).toMatchObject({
      ok: true,
      remaining: '৳0.00',
      excess: '৳10,000.00',
      hasExcess: true,
    });
  });
});

describe('tax advice notice', () => {
  it('tells people to consult a qualified tax lawyer, in both languages', () => {
    expect(taxAdviceNotice('en')).toContain('consult a qualified tax lawyer');
    expect(taxAdviceNotice('bn')).toContain('যোগ্য কর আইনজীবীর পরামর্শ নিন');
  });
});
