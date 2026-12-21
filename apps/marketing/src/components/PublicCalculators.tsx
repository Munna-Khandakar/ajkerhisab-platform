import { useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Locale } from '@ajkerhisab/i18n';
import { SavingsCalculator } from './SavingsCalculator';
import { LoanCalculator } from './LoanCalculator';
import { TaxCalculator } from './TaxCalculator';

export function PublicCalculators({ locale }: { locale: Locale }) {
  const id = useId();
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const labels =
    locale === 'bn' ? ['সঞ্চয়', 'ঋণের EMI', 'আয়কর'] : ['Savings', 'Loan EMI', 'Income tax'];
  function navigate(event: KeyboardEvent, index: number) {
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % labels.length
        : event.key === 'ArrowLeft'
          ? (index + labels.length - 1) % labels.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? labels.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    refs.current[next]?.focus();
  }
  return (
    <div className="calculator-tools">
      <div
        role="tablist"
        aria-label={locale === 'bn' ? 'পাবলিক ক্যালকুলেটর' : 'Public calculators'}
        className="calculator-tabs"
      >
        {labels.map((label, index) => (
          <button
            key={index}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel-${index}`}
            aria-selected={active === index}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => navigate(event, index)}
          >
            {label}
          </button>
        ))}
      </div>
      {labels.map((_, index) => (
        <div
          key={index}
          role="tabpanel"
          id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`}
          hidden={active !== index}
        >
          {active === index &&
            (index === 0 ? (
              <SavingsCalculator locale={locale} />
            ) : index === 1 ? (
              <LoanCalculator locale={locale} />
            ) : (
              <TaxCalculator locale={locale} />
            ))}
        </div>
      ))}
    </div>
  );
}
