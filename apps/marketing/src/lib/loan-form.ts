import { calculateLoan } from '@ajkerhisab/calculators';
import { annualRateTextSchema, loanCalculatorSchema, monthTextSchema } from '@ajkerhisab/contracts';
import { toLatinDigits, type Locale } from '@ajkerhisab/i18n';
import { formatMoney, safeParseMoney } from '@ajkerhisab/money';

export interface LoanFormInput {
  principal: string;
  rate: string;
  months: string;
}
export function calculateLoanForm(input: LoanFormInput, locale: Locale) {
  const l = (en: string, bn: string) => (locale === 'bn' ? bn : en);
  const invalid = (field: keyof LoanFormInput, message: string) => ({
    ok: false as const,
    field,
    message,
  });
  const principal = safeParseMoney(input.principal);
  if (
    !principal.success ||
    principal.data.minor <= 0n ||
    principal.data.minor.toString().length > 20
  )
    return invalid(
      'principal',
      l(
        'Enter a positive loan amount (up to 20 poisha digits).',
        'শূন্যের চেয়ে বেশি ঋণের পরিমাণ লিখুন (পয়সায় সর্বোচ্চ ২০ অঙ্ক)।',
      ),
    );
  const rateText = toLatinDigits(input.rate.trim());
  if (!annualRateTextSchema.safeParse(rateText).success)
    return invalid(
      'rate',
      l(
        'Enter an annual rate from 0 to 100%, with up to two decimal places.',
        '০ থেকে ১০০%-এর মধ্যে বার্ষিক হার লিখুন, সর্বোচ্চ দুই দশমিক ঘর।',
      ),
    );
  const [whole, fraction = ''] = rateText.split('.');
  const annualRateBps = Number(BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0')));
  if (annualRateBps > 10_000)
    return invalid(
      'rate',
      l('The annual rate cannot exceed 100%.', 'বার্ষিক হার ১০০%-এর বেশি হতে পারবে না।'),
    );
  const monthsText = toLatinDigits(input.months.trim());
  if (!monthTextSchema.safeParse(monthsText).success || Number(monthsText) > 360)
    return invalid(
      'months',
      l('Enter whole months between 1 and 360.', '১ থেকে ৩৬০-এর মধ্যে পূর্ণসংখ্যায় মাস লিখুন।'),
    );
  const parsed = loanCalculatorSchema.safeParse({
    principal: principal.data.minor.toString(),
    annualRateBps,
    months: Number(monthsText),
  });
  if (!parsed.success)
    return invalid('principal', l('Check the loan inputs.', 'ঋণের তথ্য যাচাই করুন।'));
  const result = calculateLoan({
    principal: principal.data,
    annualRateBps,
    months: parsed.data.months,
  });
  const fmt = (amount: typeof result.monthly) => formatMoney(amount, { locale });
  return {
    ok: true as const,
    monthly: fmt(result.monthly),
    total: fmt(result.total),
    interest: fmt(result.interest),
    finalPayment: fmt(result.finalPayment),
    payments: result.schedule.length,
  };
}
