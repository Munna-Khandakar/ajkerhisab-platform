import { useId, useState, useSyncExternalStore, type SubmitEvent } from 'react';
import { Button, Card, CardTitle, CardDescription } from '@ajkerhisab/ui';
import { formatInteger, type Locale } from '@ajkerhisab/i18n';
import { calculateLoanForm, type LoanFormInput } from '../lib/loan-form';
import { CalculatorActions } from './CalculatorActions';

const subscribe = () => () => {};
export function LoanCalculator({ locale }: { locale: Locale }) {
  const l = (en: string, bn: string) => (locale === 'bn' ? bn : en);
  const id = useId();
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [form, setForm] = useState<LoanFormInput>({ principal: '', rate: '9.5', months: '36' });
  const [result, setResult] = useState<ReturnType<typeof calculateLoanForm> | null>(null);
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setResult(calculateLoanForm(form, locale));
  };
  const field = (key: keyof LoanFormInput, label: string) => {
    const invalid = result?.ok === false && result.field === key;
    return (
      <label className="savings-field grid gap-1 text-sm font-semibold" htmlFor={`${id}-${key}`}>
        {label}
        <input
          id={`${id}-${key}`}
          inputMode={key === 'months' ? 'numeric' : 'decimal'}
          autoComplete="off"
          disabled={!ready}
          value={form[key]}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${id}-error` : undefined}
          className="w-full rounded-sm border border-control-border bg-control px-3 py-2 text-base text-foreground aria-invalid:border-danger"
          onChange={(event) => {
            setForm({ ...form, [key]: event.target.value });
            setResult(null);
          }}
        />
      </label>
    );
  };
  return (
    <Card className="savings-card grid gap-5">
      <div>
        <CardTitle>{l('Loan EMI calculator', 'ঋণের EMI ক্যালকুলেটর')}</CardTitle>
        <CardDescription>
          {l('A clearer view of your monthly commitment.', 'মাসিক কিস্তির স্পষ্ট ধারণা।')}
        </CardDescription>
      </div>
      <form className="savings-form" onSubmit={submit} noValidate>
        {field('principal', l('Loan amount (৳)', 'ঋণের পরিমাণ (৳)'))}
        {field('rate', l('Annual interest rate (%)', 'বার্ষিক সুদের হার (%)'))}
        {field('months', l('Loan term (months)', 'ঋণের মেয়াদ (মাস)'))}
        <Button type="submit" disabled={!ready}>
          {l('Calculate', 'হিসাব করুন')} <span aria-hidden="true">↗</span>
        </Button>
      </form>
      <div className={`savings-result-panel ${result?.ok ? 'has-result' : ''}`} aria-live="polite">
        {result === null && (
          <p>
            {l('Your repayment estimate will appear here.', 'কিস্তির আনুমানিক হিসাব এখানে দেখাবে।')}
          </p>
        )}
        {result?.ok === false && (
          <p role="alert" id={`${id}-error`} className="text-danger">
            {result.message}
          </p>
        )}
        {result?.ok === true && (
          <div data-testid="loan-result">
            <span className="savings-result-label">
              {l('ESTIMATED MONTHLY EMI', 'আনুমানিক মাসিক EMI')}
            </span>
            <p>
              <strong className="tabular">{result.monthly}</strong>
            </p>
            <dl className="calculator-summary">
              <div>
                <dt>{l('Total interest', 'মোট সুদ')}</dt>
                <dd>{result.interest}</dd>
              </div>
              <div>
                <dt>{l('Total repayment', 'মোট পরিশোধ')}</dt>
                <dd>{result.total}</dd>
              </div>
              <div>
                <dt>{l('Final payment', 'শেষ কিস্তি')}</dt>
                <dd>{result.finalPayment}</dd>
              </div>
              <div>
                <dt>{l('Payments', 'কিস্তির সংখ্যা')}</dt>
                <dd>{formatInteger(BigInt(result.payments), locale)}</dd>
              </div>
            </dl>
            <CalculatorActions locale={locale} kind="loan" input={form} result={result} />
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {l(
          'Fixed nominal annual rate with monthly reducing balance; excludes fees and insurance. Regular EMI rounds up to poisha, monthly interest rounds half-even, and the final payment is adjusted. Not a lender quote.',
          'নির্দিষ্ট বার্ষিক হারে মাসিক হ্রাসমান স্থিতির হিসাব; ফি ও বীমা বাদ। সাধারণ EMI পরবর্তী পয়সায় ঊর্ধ্বমুখী, মাসিক সুদ half-even পদ্ধতিতে পূর্ণ পয়সায় ধরা হয়; শেষ কিস্তি সমন্বয় করা হয়। ঋণদাতার প্রস্তাব নয়।',
        )}
      </p>
    </Card>
  );
}
