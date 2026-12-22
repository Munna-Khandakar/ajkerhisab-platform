import { calculateIncomeTax, BANGLADESH_TAX_RULE } from '@ajkerhisab/calculators';
import { taxCalculatorSchema, dependantTextSchema } from '@ajkerhisab/contracts';
import { toLatinDigits, type Locale } from '@ajkerhisab/i18n';
import { formatMoney, money, safeParseMoney, type Money } from '@ajkerhisab/money';

/** Shown with every tax estimate and saved with a downloaded scenario. */
export function taxAdviceNotice(locale: Locale): string {
  return locale === 'bn'
    ? 'এটি আনুমানিক হিসাব, কর পরামর্শ নয়। রিটার্ন দাখিল বা কোনো আর্থিক সিদ্ধান্ত নেওয়ার আগে অবশ্যই একজন যোগ্য কর আইনজীবীর পরামর্শ নিন।'
    : 'This is an estimate, not tax advice. Before you file a return or make a financial decision, you must consult a qualified tax lawyer.';
}

export interface TaxFormInput {
  incomeYear: string;
  category: string;
  income: string;
  eligibleDependants: string;
  firstTime: boolean;
  rebate: string;
  surcharge: string;
  paid: string;
  ordinaryIncomeConfirmed: boolean;
}
export function calculateTaxForm(input: TaxFormInput, locale: Locale) {
  const l = (en: string, bn: string) => (locale === 'bn' ? bn : en);
  const invalid = (field: keyof TaxFormInput, message: string) => ({
    ok: false as const,
    field,
    message,
  });
  const amounts = { income: '', rebate: '', surcharge: '', paid: '' };
  for (const key of ['income', 'rebate', 'surcharge', 'paid'] as const) {
    const parsed = safeParseMoney(key !== 'income' && input[key].trim() === '' ? '0' : input[key]);
    if (!parsed.success || parsed.data.minor < 0n || parsed.data.minor.toString().length > 20)
      return invalid(
        key,
        l(
          'Enter a nonnegative BDT amount, up to 20 poisha digits.',
          'শূন্য বা তার বেশি টাকার পরিমাণ লিখুন, পয়সায় সর্বোচ্চ ২০ অঙ্ক।',
        ),
      );
    amounts[key] = parsed.data.minor.toString();
  }
  const dependants = toLatinDigits(input.eligibleDependants.trim());
  if (!dependantTextSchema.safeParse(dependants).success || Number(dependants) > 20)
    return invalid(
      'eligibleDependants',
      l('Enter 0–20 eligible dependants.', '০ থেকে ২০ জন যোগ্য নির্ভরশীলের সংখ্যা লিখুন।'),
    );
  const parsed = taxCalculatorSchema.safeParse({
    ...input,
    ...amounts,
    eligibleDependants: Number(dependants),
  });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0] as keyof TaxFormInput;
    return invalid(
      field,
      field === 'ordinaryIncomeConfirmed'
        ? l(
            'Confirm that the ordinary-income assumptions apply before calculating.',
            'হিসাবের আগে সাধারণ আয়ের শর্তগুলো প্রযোজ্য বলে নিশ্চিত করুন।',
          )
        : l(
            'Choose a supported year and taxpayer category.',
            'সমর্থিত আয়বর্ষ ও করদাতার শ্রেণি বেছে নিন।',
          ),
    );
  }
  const data = parsed.data;
  try {
    const r = calculateIncomeTax({
      ...data,
      income: money(data.income),
      rebate: money(data.rebate),
      surcharge: money(data.surcharge),
      paid: money(data.paid),
    });
    const fmt = (m: Money) => formatMoney(m, { locale });
    return {
      ok: true as const,
      ruleVersion: r.ruleVersion,
      assessmentYear: r.assessmentYear,
      threshold: fmt(r.threshold),
      slab: fmt(r.slab),
      minimum: fmt(r.minimum),
      rebate: fmt(r.rebate),
      surcharge: fmt(r.surcharge),
      paid: fmt(r.paid),
      liability: fmt(r.liability),
      remaining: fmt(r.remaining),
      excess: fmt(r.excess),
      hasExcess: r.excess.minor > 0n,
      rows: r.rows.map((row) => ({ rate: row.rate, income: fmt(row.income), tax: fmt(row.tax) })),
      source: BANGLADESH_TAX_RULE.source,
      notice: taxAdviceNotice(locale),
    };
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return invalid(
      'rebate',
      l(
        'The verified rebate cannot exceed the tax calculated from the bands.',
        'যাচাই করা রেয়াত করধাপে হিসাব করা করের চেয়ে বেশি হতে পারবে না।',
      ),
    );
  }
}
