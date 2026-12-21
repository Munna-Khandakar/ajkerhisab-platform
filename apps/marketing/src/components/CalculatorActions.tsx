import type { Locale } from '@ajkerhisab/i18n';

/** Explicit local export only; public scenarios are never persisted automatically. */
export function CalculatorActions({
  locale,
  kind,
  input,
  result,
}: {
  locale: Locale;
  kind: string;
  input: object;
  result: object;
}) {
  const l = (en: string, bn: string) => (locale === 'bn' ? bn : en);
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ calculator: kind, locale, input, result }, null, 2)], {
        type: 'application/json',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `ajkerhisab-${kind}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="calculator-actions">
      <button type="button" onClick={() => window.print()}>
        {l('Print / Save PDF', 'প্রিন্ট / PDF সংরক্ষণ')}
      </button>
      <button type="button" onClick={download}>
        {l('Download scenario', 'হিসাব ডাউনলোড')}
      </button>
    </div>
  );
}
