import { useId, useState, type SubmitEvent } from 'react';
import { Button, Card, CardDescription, CardTitle } from '@ajkerhisab/ui';
import {
  calculateSavingsPlan,
  type SavingsFormInput,
  type SavingsFormResult,
} from '../lib/savings-form';

const fieldClass =
  'w-full rounded-sm border border-control-border bg-control px-3 py-2 text-base text-foreground aria-invalid:border-danger';

/** Public savings calculator island. Client-side only; no data leaves the browser. */
export function SavingsCalculator() {
  const id = useId();
  const [form, setForm] = useState<SavingsFormInput>({ target: '', saved: '', months: '12' });
  const [result, setResult] = useState<SavingsFormResult | null>(null);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setResult(calculateSavingsPlan(form));
  };
  const invalid = (field: keyof SavingsFormInput) => result?.ok === false && result.field === field;
  const field = (name: keyof SavingsFormInput, label: string, inputMode: 'decimal' | 'numeric') => (
    <label className="grid gap-1 text-sm font-semibold" htmlFor={`${id}-${name}`}>
      {label}
      <input
        id={`${id}-${name}`}
        name={name}
        inputMode={inputMode}
        autoComplete="off"
        className={fieldClass}
        value={form[name]}
        aria-invalid={invalid(name) || undefined}
        aria-describedby={invalid(name) ? `${id}-error` : undefined}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
      />
    </label>
  );

  return (
    <Card className="grid gap-4">
      <div>
        <CardTitle>Savings calculator</CardTitle>
        <CardDescription>
          How much to set aside each month. Accepts English or Bangla digits.
        </CardDescription>
      </div>
      <form className="grid gap-3 sm:grid-cols-3" onSubmit={onSubmit} noValidate>
        {field('target', 'Target (৳)', 'decimal')}
        {field('saved', 'Already saved (৳)', 'decimal')}
        {field('months', 'Months', 'numeric')}
        <Button type="submit" variant="primary" className="sm:col-span-3">
          Calculate
        </Button>
      </form>
      <div aria-live="polite" className="min-h-12">
        {result?.ok === true && (
          <p data-testid="savings-result">
            Save <strong className="tabular text-xl">{result.monthly}</strong> per month for{' '}
            {result.months} months.
          </p>
        )}
        {result?.ok === false && (
          <p id={`${id}-error`} role="alert" className="text-danger">
            {result.message}
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        An estimate without interest or inflation. Not financial advice.
      </p>
    </Card>
  );
}
