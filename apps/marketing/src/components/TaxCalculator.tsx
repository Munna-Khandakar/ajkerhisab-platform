import { useId, useState, useSyncExternalStore, type SubmitEvent } from 'react';
import { Button, Card, CardTitle, CardDescription } from '@ajkerhisab/ui';
import { formatDate, formatInteger, toBanglaDigits, type Locale } from '@ajkerhisab/i18n';
import { BANGLADESH_TAX_RULE } from '@ajkerhisab/calculators';
import { calculateTaxForm, taxAdviceNotice, type TaxFormInput } from '../lib/tax-form';
import { CalculatorActions } from './CalculatorActions';

const subscribe = () => () => {};
/** The rule's income years (oldest first) and the version number it records: never typed here. */
const YEARS = Object.entries(BANGLADESH_TAX_RULE.years);
const LATEST_YEAR = YEARS.at(-1)![0];
const RULE_NUMBER =
  /-v(\d+)$/.exec(BANGLADESH_TAX_RULE.version)?.[1] ?? BANGLADESH_TAX_RULE.version;
const dash = (year: string) => year.replace('-', '–');
const control =
  'w-full rounded-sm border border-control-border bg-control px-3 py-2 text-base text-foreground aria-invalid:border-danger';
export function TaxCalculator({ locale }: { locale: Locale }) {
  const l = (en: string, bn: string) => (locale === 'bn' ? bn : en);
  const id = useId();
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [form, setForm] = useState<TaxFormInput>({
    incomeYear: LATEST_YEAR,
    category: 'general',
    income: '',
    eligibleDependants: '0',
    firstTime: false,
    rebate: '',
    surcharge: '',
    paid: '',
    ordinaryIncomeConfirmed: false,
  });
  const [result, setResult] = useState<ReturnType<typeof calculateTaxForm> | null>(null);
  const change = <K extends keyof TaxFormInput>(key: K, value: TaxFormInput[K]) => {
    setForm({ ...form, [key]: value });
    setResult(null);
  };
  const invalid = (key: keyof TaxFormInput) => result?.ok === false && result.field === key;
  const attrs = (key: keyof TaxFormInput) => ({
    id: `${id}-${key}`,
    disabled: !ready,
    'aria-invalid': invalid(key) || undefined,
    'aria-describedby': invalid(key) ? `${id}-error` : undefined,
  });
  const field = (
    key: 'income' | 'rebate' | 'surcharge' | 'paid' | 'eligibleDependants',
    label: string,
  ) => (
    <label className="savings-field grid gap-1 text-sm font-semibold" htmlFor={`${id}-${key}`}>
      {label}
      <input
        {...attrs(key)}
        className={control}
        value={form[key]}
        autoComplete="off"
        inputMode={key === 'eligibleDependants' ? 'numeric' : 'decimal'}
        onChange={(e) => change(key, e.target.value)}
      />
    </label>
  );
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setResult(calculateTaxForm(form, locale));
  };
  return (
    <Card className="savings-card grid gap-5">
      <div>
        <CardTitle>{l('Income tax estimate', 'আয়করের আনুমানিক হিসাব')}</CardTitle>
        <CardDescription>
          {l(
            'Bangladesh · ordinary individual taxable income.',
            'বাংলাদেশ · ব্যক্তির সাধারণ করযোগ্য আয়।',
          )}
        </CardDescription>
      </div>
      <p className="tax-advice" role="note" data-testid="tax-advice">
        {taxAdviceNotice(locale)}
      </p>
      <form className="tax-form" onSubmit={submit} noValidate>
        <label
          className="savings-field grid gap-1 text-sm font-semibold"
          htmlFor={`${id}-incomeYear`}
        >
          {l('Income year (July–June)', 'আয়বর্ষ (জুলাই–জুন)')}
          <select
            {...attrs('incomeYear')}
            className={control}
            value={form.incomeYear}
            onChange={(e) => change('incomeYear', e.target.value)}
          >
            {YEARS.map(([year, assessment]) => (
              <option key={year} value={year}>
                {l(
                  `${dash(year)} → assessment ${dash(assessment)}`,
                  toBanglaDigits(`${dash(year)} → করবর্ষ ${dash(assessment)}`),
                )}
              </option>
            ))}
          </select>
        </label>
        <label
          className="savings-field grid gap-1 text-sm font-semibold"
          htmlFor={`${id}-category`}
        >
          {l('Taxpayer category', 'করদাতার শ্রেণি')}
          <select
            {...attrs('category')}
            className={control}
            value={form.category}
            onChange={(e) => change('category', e.target.value)}
          >
            <option value="general">{l('General taxpayer', 'সাধারণ করদাতা')}</option>
            <option value="womenSenior">
              {l('Woman / age 65 or above', 'মহিলা / ৬৫ বছর বা তার বেশি')}
            </option>
            <option value="disabilityThirdGender">
              {l('Person with disability / third gender', 'প্রতিবন্ধী ব্যক্তি / তৃতীয় লিঙ্গ')}
            </option>
            <option value="gazetted">
              {l(
                'Gazetted war-wounded freedom fighter / injured July Warrior',
                'গেজেটভুক্ত যুদ্ধাহত মুক্তিযোদ্ধা / আহত জুলাই যোদ্ধা',
              )}
            </option>
          </select>
        </label>
        {field('income', l('Annual taxable income (৳)', 'বার্ষিক করযোগ্য আয় (৳)'))}
        <p className="tax-help">
          {l(
            'Enter income after separately verified exemptions and deductions, not gross salary.',
            'আলাদাভাবে যাচাই করা ছাড় ও বিয়োজনের পরের আয় লিখুন; মোট বেতন নয়।',
          )}
        </p>
        {field(
          'eligibleDependants',
          l('Eligible dependants with disabilities', 'যোগ্য প্রতিবন্ধী নির্ভরশীল'),
        )}
        <p className="tax-help">
          {l(
            'Only an eligible parent or legal guardian may claim. Both parents cannot claim the same dependant.',
            'শুধু যোগ্য পিতা-মাতা বা আইনানুগ অভিভাবক দাবি করতে পারবেন। একই নির্ভরশীলের জন্য উভয় পিতা-মাতা দাবি করতে পারবেন না।',
          )}
        </p>
        <label className="calculator-check">
          <input
            {...attrs('firstTime')}
            type="checkbox"
            checked={form.firstTime}
            onChange={(e) => change('firstTime', e.target.checked)}
          />
          {l('I qualify as a new taxpayer', 'আমি নতুন করদাতার সুবিধার যোগ্য')}
        </label>
        <details className="tax-adjustments">
          <summary>
            {l(
              'Verified adjustments and tax already paid',
              'যাচাই করা সমন্বয় ও ইতিমধ্যে পরিশোধিত কর',
            )}
          </summary>
          <div className="tax-form">
            {field('rebate', l('Verified rebate (৳)', 'যাচাই করা রেয়াত (৳)'))}
            {field('surcharge', l('Verified surcharge (৳)', 'যাচাই করা সারচার্জ (৳)'))}
            {field(
              'paid',
              l('Adjustable TDS / advance tax paid (৳)', 'সমন্বয়যোগ্য উৎসে / অগ্রিম পরিশোধিত কর (৳)'),
            )}
            <p className="tax-help">
              {l(
                'Optional; blank means zero. Verify eligibility and amounts separately. Final-tax payments are outside this estimate.',
                'ঐচ্ছিক; খালি রাখলে শূন্য। যোগ্যতা ও পরিমাণ আলাদাভাবে যাচাই করুন। চূড়ান্ত করদায়ের পরিশোধ এই হিসাবে নেই।',
              )}
            </p>
          </div>
        </details>
        <label className="calculator-check">
          <input
            {...attrs('ordinaryIncomeConfirmed')}
            type="checkbox"
            checked={form.ordinaryIncomeConfirmed}
            onChange={(e) => change('ordinaryIncomeConfirmed', e.target.checked)}
          />
          {l(
            'I am a resident individual or non-resident Bangladeshi, using ordinary-rate income only. No special-rate, final or turnover tax applies to these inputs.',
            'আমি নিবাসী ব্যক্তি বা অনিবাসী বাংলাদেশি; শুধু সাধারণ হারের আয় দিচ্ছি। এই তথ্যে বিশেষ হার, চূড়ান্ত করদায় বা টার্নওভার কর প্রযোজ্য নয়।',
          )}
        </label>
        <Button type="submit" disabled={!ready}>
          {l('Calculate', 'হিসাব করুন')} <span aria-hidden="true">↗</span>
        </Button>
      </form>
      <div className={`savings-result-panel ${result?.ok ? 'has-result' : ''}`} aria-live="polite">
        {result === null && (
          <p>
            {l(
              'Your tax estimate and band breakdown will appear here.',
              'আনুমানিক কর ও করধাপের বিবরণ এখানে দেখাবে।',
            )}
          </p>
        )}
        {result?.ok === false && (
          <p role="alert" id={`${id}-error`} className="text-danger">
            {result.message}
          </p>
        )}
        {result?.ok === true && (
          <div data-testid="tax-result">
            <span className="savings-result-label">
              {l('ESTIMATED REMAINING TAX', 'আনুমানিক বাকি কর')}
            </span>
            <p>
              <strong className="tabular">{result.remaining}</strong>
            </p>
            <p className="text-sm">
              {l('Assessment year', 'করবর্ষ')}{' '}
              {locale === 'bn' ? toBanglaDigits(result.assessmentYear) : result.assessmentYear}
            </p>
            <dl className="calculator-summary">
              {[
                [l('Tax-free threshold', 'করমুক্ত সীমা'), result.threshold],
                [l('Band tax', 'করধাপের কর'), result.slab],
                [l('Minimum tax floor', 'ন্যূনতম কর'), result.minimum],
                [l('Verified rebate', 'যাচাই করা রেয়াত'), result.rebate],
                [l('Verified surcharge', 'যাচাই করা সারচার্জ'), result.surcharge],
                [l('Estimated liability', 'আনুমানিক করদায়'), result.liability],
                [l('Tax already paid', 'ইতিমধ্যে পরিশোধিত কর'), result.paid],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {result.hasExcess && (
              <p className="tax-help">
                {l(
                  'Excess paid (not a refund determination):',
                  'অতিরিক্ত পরিশোধ (ফেরতের সিদ্ধান্ত নয়):',
                )}{' '}
                {result.excess}
              </p>
            )}
            <details className="tax-breakdown">
              <summary>{l('View tax bands', 'করধাপ দেখুন')}</summary>
              <div className="tax-table-scroll">
                <table>
                  <caption>
                    {l('Ordinary progressive income bands', 'সাধারণ প্রগতিশীল করধাপ')}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{l('Rate', 'হার')}</th>
                      <th scope="col">{l('Income in band', 'ধাপে আয়')}</th>
                      <th scope="col">{l('Tax', 'কর')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((row) => (
                      <tr key={row.rate}>
                        <th scope="row">{formatInteger(BigInt(row.rate), locale)}%</th>
                        <td>{row.income}</td>
                        <td>{row.tax}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <CalculatorActions locale={locale} kind="income-tax" input={form} result={result} />
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {l(
          'Planning estimate, not a filed return. Does not determine exemptions, rebate/surcharge eligibility, special taxes, filing obligations, timing rebates or late-filing additions. Band tax rounds half-even to poisha; filing rounding may differ.',
          'পরিকল্পনার আনুমানিক হিসাব, দাখিল করা রিটার্ন নয়। ছাড়, রেয়াত/সারচার্জের যোগ্যতা, বিশেষ কর, দাখিলের বাধ্যবাধকতা, সময়ভিত্তিক রেয়াত বা বিলম্বের অতিরিক্ত কর নির্ধারণ করে না। করধাপে half-even পদ্ধতিতে পূর্ণ পয়সায় হিসাব হয়; রিটার্নে রাউন্ডিং আলাদা হতে পারে।',
        )}
      </p>
      <p className="tax-source">
        <a href={BANGLADESH_TAX_RULE.source} target="_blank" rel="noopener noreferrer">
          {l('Finance Act 2026 · Schedule 2', 'অর্থ আইন ২০২৬ · তফসিল ২')} ↗
        </a>
        <br />
        <a href={BANGLADESH_TAX_RULE.rebateSource} target="_blank" rel="noopener noreferrer">
          {l('Income Tax Act · section 78', 'আয়কর আইন · ধারা ৭৮')} ↗
        </a>
        <br />
        {(() => {
          const date = formatDate(
            new Date(`${BANGLADESH_TAX_RULE.review.reviewedOn}T12:00:00+06:00`),
            locale,
            {
              dateStyle: 'long',
            },
          );
          return l(
            `Rules checked: ${date} · version ${RULE_NUMBER}`,
            `নিয়ম যাচাই: ${date} · সংস্করণ ${toBanglaDigits(RULE_NUMBER)}`,
          );
        })()}
      </p>
    </Card>
  );
}
