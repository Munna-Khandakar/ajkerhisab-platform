import { useId, useState, useSyncExternalStore, type SubmitEvent } from 'react';
import { Button, Card, CardDescription, CardTitle } from '@ajkerhisab/ui';
import { formatInteger, type Locale } from '@ajkerhisab/i18n';
import { CalculatorActions } from './CalculatorActions';
import {
  calculateSavingsPlan,
  type SavingsFormInput,
  type SavingsFormResult,
} from '../lib/savings-form';

const fieldClass =
  'w-full rounded-sm border border-control-border bg-control px-3 py-2 text-base text-foreground aria-invalid:border-danger';
const subscribeToHydration = () => () => {};

/** Public savings calculator island. Client-side only; no data leaves the browser. */
export function SavingsCalculator({ locale = 'en' }: { locale?: Locale }) {
  const l = (en: string, bn: string) => (locale === 'bn' ? bn : en);
  const id = useId();
  // Until hydrated, disabled controls prevent a native GET submission of financial inputs.
  const ready = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const [form, setForm] = useState<SavingsFormInput>({ target: '', saved: '', months: '12' });
  const [result, setResult] = useState<SavingsFormResult | null>(null);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setResult(calculateSavingsPlan(form, locale));
  };
  const invalid = (field: keyof SavingsFormInput) => result?.ok === false && result.field === field;
  const field = (name: keyof SavingsFormInput, label: string, inputMode: 'decimal' | 'numeric') => (
    <label
      className={`savings-field savings-field-${name} grid gap-1 text-sm font-semibold`}
      htmlFor={`${id}-${name}`}
    >
      {label}
      <input
        id={`${id}-${name}`}
        name={name}
        inputMode={inputMode}
        autoComplete="off"
        disabled={!ready}
        className={fieldClass}
        value={form[name]}
        aria-invalid={invalid(name) || undefined}
        aria-describedby={invalid(name) ? `${id}-error` : undefined}
        onChange={(e) => {
          setForm({ ...form, [name]: e.target.value });
          setResult(null);
        }}
      />
    </label>
  );

  return (
    <Card className="savings-card grid gap-5">
      <div className="calculator-heading">
        <span className="calculator-heading-icon" aria-hidden="true">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          >
            <path d="M20 12a8 8 0 1 1-8-8m0 4a4 4 0 1 0 4 4m-4 0 8-8m-5 0h5v5" />
          </svg>
        </span>
        <div>
          <CardTitle>{l('Savings calculator', 'সঞ্চয় ক্যালকুলেটর')}</CardTitle>
          <CardDescription>
            {l('A simple plan for what matters to you.', 'আপনার লক্ষ্যের জন্য সহজ পরিকল্পনা।')}
          </CardDescription>
        </div>
      </div>
      <form className="savings-form" onSubmit={onSubmit} noValidate>
        {field('target', l('Target (৳)', 'লক্ষ্যের পরিমাণ (৳)'), 'decimal')}
        {field('saved', l('Already saved (৳)', 'ইতিমধ্যে জমেছে (৳)'), 'decimal')}
        {field('months', l('Months', 'মাস'), 'numeric')}
        <Button type="submit" variant="primary" disabled={!ready}>
          {l('Calculate', 'হিসাব করুন')}
          <span aria-hidden="true">↗</span>
        </Button>
      </form>
      <div
        aria-live="polite"
        className={`savings-result-panel ${result?.ok === true ? 'has-result' : ''}`}
      >
        {result === null && (
          <p className="text-sm text-muted-foreground">
            {!ready
              ? l('Loading calculator…', 'ক্যালকুলেটর প্রস্তুত হচ্ছে…')
              : l(
                  'Your monthly savings target will appear here.',
                  'মাসিক সঞ্চয়ের পরিমাণ এখানে দেখাবে।',
                )}
          </p>
        )}
        {result?.ok === true && (
          <div data-testid="savings-result">
            <span className="savings-result-label">
              {l('YOUR MONTHLY PLAN', 'আপনার মাসিক পরিকল্পনা')}
            </span>
            {locale === 'en' ? (
              <p>
                <strong className="tabular">{result.monthly}</strong>
                <span>per month for {result.months} months.</span>
              </p>
            ) : (
              <p>
                <strong className="tabular">{result.monthly}</strong>
                <span>
                  {formatInteger(BigInt(result.months), locale)} মাসের জন্য প্রতি মাসে সঞ্চয় করুন।
                </span>
              </p>
            )}
            <CalculatorActions locale={locale} kind="savings" input={form} result={result} />
          </div>
        )}
        {result?.ok === false && (
          <p id={`${id}-error`} role="alert" className="text-danger">
            {result.message}
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {l(
          'An estimate without interest, fees or inflation. Monthly amounts round up to the next poisha.',
          'সুদ, ফি ও মূল্যস্ফীতি বাদ দিয়ে আনুমানিক হিসাব। মাসিক পরিমাণ পরবর্তী পূর্ণ পয়সায় ঊর্ধ্বমুখী করে ধরা হয়।',
        )}
      </p>
    </Card>
  );
}
