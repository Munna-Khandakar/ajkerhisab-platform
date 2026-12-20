import { useId, useState, type KeyboardEvent } from 'react';
import { Brand } from '@ajkerhisab/ui';
import { formatMoney } from '@ajkerhisab/money';
import type { Locale } from '@ajkerhisab/i18n';
import { AccountIcon, type AccountIconImages } from './AccountIcon';

type View = 'overview' | 'accounts' | 'planning';

/** Fictional, browser-local sample. Never reads a workspace or writes financial records. */
export function ProductPreview({
  locale = 'en',
  accountIcons,
}: {
  locale?: Locale;
  accountIcons: AccountIconImages;
}) {
  const id = useId();
  const [view, setView] = useState<View>('overview');
  const l = (en: string, bn: string) => (locale === 'bn' ? bn : en);
  const money = (minor: bigint) =>
    formatMoney({ minor, currency: 'BDT' }, { locale, trimZeroFraction: true });
  const tabs: { key: View; label: string }[] = [
    { key: 'overview', label: l('Overview', 'সারসংক্ষেপ') },
    { key: 'accounts', label: l('Accounts', 'অ্যাকাউন্ট') },
    { key: 'planning', label: l('Planning', 'পরিকল্পনা') },
  ];
  const accounts = [
    { name: l('Cash wallet', 'নগদ টাকা'), kind: l('Cash', 'নগদ'), icon: 'cash', minor: 700000n },
    {
      name: l('Bank account', 'ব্যাংক অ্যাকাউন্ট'),
      kind: l('Bank', 'ব্যাংক'),
      icon: 'bank',
      minor: 17495000n,
    },
    { name: 'bKash', kind: l('Mobile wallet', 'মোবাইল ওয়ালেট'), icon: 'bkash', minor: 885000n },
  ] as const;
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const moves: Record<string, number> = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setView(tabs[next]!.key);
    event.currentTarget.parentElement
      ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
      [next]?.focus();
  }
  return (
    <div className="product-scene">
      <div className="scene-orbit" aria-hidden="true" />
      <span className="scene-annotation" aria-hidden="true">
        {l('A place for every Taka', 'প্রতিটি টাকার এক ঠিকানা')}
        <svg viewBox="0 0 80 40" fill="none">
          <path
            d="M3 4c15 32 36 35 68 16m-15-3 18 1-4 15"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <div className="product-preview" id="product-preview">
        <div className="preview-chrome">
          <span className="window-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>app.ajkerhisab.com</span>
          <span className="sample-label">{l('Product preview', 'পণ্যের নমুনা')}</span>
        </div>
        <div className="preview-layout">
          <aside className="preview-sidebar" aria-label={l('Sample workspace', 'নমুনা ওয়ার্কস্পেস')}>
            <Brand />
            <div className="preview-workspace">
              <span className="mini-icon">৳</span>
              <div>
                <b>{l('Personal Finance', 'ব্যক্তিগত হিসাব')}</b>
                <small>{l('Private workspace', 'ব্যক্তিগত ওয়ার্কস্পেস')}</small>
              </div>
            </div>
            <p className="preview-nav-label">{l('YOUR WORKSPACE', 'আপনার ওয়ার্কস্পেস')}</p>
            {tabs.map((tab) => (
              <div
                key={tab.key}
                className={`preview-nav-item ${view === tab.key ? 'selected' : ''}`}
              >
                <span aria-hidden="true">
                  {tab.key === 'overview' ? '▦' : tab.key === 'accounts' ? '▤' : '◎'}
                </span>
                {tab.label}
              </div>
            ))}
            <div className="preview-sidebar-note">
              <span className="mini-icon">MK</span>
              <div>
                <b>{l('Sample workspace', 'নমুনা ওয়ার্কস্পেস')}</b>
                <small>{l('Fictional data only', 'সব তথ্য কাল্পনিক')}</small>
              </div>
            </div>
          </aside>
          <div className="preview-main">
            <div className="preview-heading">
              <div>
                <p className="eyebrow">
                  {l('DECEMBER 2026 · SAMPLE DATA', 'ডিসেম্বর ২০২৬ · নমুনা তথ্য')}
                </p>
                <h2>{l('Your money at a glance.', 'এক নজরে আপনার হিসাব।')}</h2>
              </div>
              <span className="workspace-badge">BDT · ৳</span>
            </div>
            <div
              className="preview-tabs"
              role="tablist"
              aria-label={l('Preview views', 'নমুনা হিসাবের দৃশ্য')}
            >
              {tabs.map((tab, index) => (
                <button
                  key={tab.key}
                  id={`${id}-${tab.key}`}
                  type="button"
                  role="tab"
                  aria-selected={view === tab.key}
                  aria-controls={`${id}-panel`}
                  tabIndex={view === tab.key ? 0 : -1}
                  onClick={() => setView(tab.key)}
                  onKeyDown={(event) => navigate(event, index)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div
              key={view}
              className="preview-view"
              id={`${id}-panel`}
              role="tabpanel"
              aria-labelledby={`${id}-${view}`}
              tabIndex={0}
            >
              {view === 'overview' && (
                <>
                  <div className="preview-kpis">
                    <div className="preview-kpi featured">
                      <span>{l('Liquid balance', 'মোট তরল ব্যালেন্স')}</span>
                      <strong>{money(19080000n)}</strong>
                      <small>{l('Cash, bank & wallets', 'নগদ, ব্যাংক ও ওয়ালেট')}</small>
                    </div>
                    <div className="preview-kpi">
                      <span>{l('Monthly income', 'মাসিক আয়')}</span>
                      <strong>{money(6500000n)}</strong>
                      <small>{l('Recorded income', 'রেকর্ড করা আয়')}</small>
                    </div>
                    <div className="preview-kpi desktop-kpi">
                      <span>{l('Monthly expenses', 'মাসিক ব্যয়')}</span>
                      <strong>{money(3755000n)}</strong>
                      <small>{l('Recorded spending', 'রেকর্ড করা ব্যয়')}</small>
                    </div>
                  </div>
                  <div className="preview-panels">
                    <div className="preview-panel">
                      <div className="panel-heading">
                        <h3>{l('Income & expenses', 'আয় ও ব্যয়')}</h3>
                        <span>{l('Last 6 months', 'গত ৬ মাস')}</span>
                      </div>
                      <div className="chart-legend">
                        <span>
                          <i />
                          {l('Income', 'আয়')}
                        </span>
                        <span>
                          <i />
                          {l('Expenses', 'ব্যয়')}
                        </span>
                      </div>
                      <div
                        className="sample-chart"
                        role="img"
                        aria-label={l(
                          'Illustrative income and expense chart, July to December. December income: 65,000 Taka; expenses: 37,550 Taka.',
                          'জুলাই থেকে ডিসেম্বরের কাল্পনিক আয় ও ব্যয়ের চার্ট। ডিসেম্বরে আয় ৬৫,০০০ টাকা; ব্যয় ৩৭,৫৫০ টাকা।',
                        )}
                      >
                        {[
                          [74, 54],
                          [78, 62],
                          [78, 45],
                          [82, 56],
                          [88, 52],
                          [88, 50],
                        ].map(([income, expense], index) => (
                          <div className="chart-month" key={index}>
                            <div className="chart-columns">
                              <i style={{ height: `${income}%` }} />
                              <i style={{ height: `${expense}%` }} />
                            </div>
                            <span>
                              {
                                (locale === 'bn'
                                  ? ['জুল', 'আগ', 'সেপ', 'অক্ট', 'নভে', 'ডিসে']
                                  : ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])[index]
                              }
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="preview-panel preview-account-panel">
                      <div className="panel-heading">
                        <h3>{l('Your accounts', 'আপনার অ্যাকাউন্ট')}</h3>
                        <span>{l('Sample', 'নমুনা')}</span>
                      </div>
                      {accounts.map((account) => (
                        <div className="sample-account" key={account.icon}>
                          <AccountIcon image={accountIcons[account.icon]} className="mini-icon" />
                          <span>{account.name}</span>
                          <b>{money(account.minor)}</b>
                        </div>
                      ))}
                      <p className="preview-footnote">
                        {l('A little clarity. Every day.', 'প্রতিদিনের হিসাবে স্বচ্ছতা।')}
                      </p>
                    </div>
                  </div>
                  <div className="preview-activity">
                    <div className="panel-heading">
                      <h3>{l('Recent activity', 'সাম্প্রতিক কার্যক্রম')}</h3>
                      <span>{l('Illustrative records', 'নমুনা রেকর্ড')}</span>
                    </div>
                    <div className="activity-record">
                      <span className="mini-icon" aria-hidden="true">
                        ↗
                      </span>
                      <span>
                        <b>{l('Monthly salary', 'মাসিক বেতন')}</b>
                        <small>{l('Bank account', 'ব্যাংক অ্যাকাউন্ট')}</small>
                      </span>
                      <strong>{money(6500000n)}</strong>
                    </div>
                    <div className="activity-record">
                      <span className="mini-icon" aria-hidden="true">
                        ↙
                      </span>
                      <span>
                        <b>{l('Weekly groceries', 'সাপ্তাহিক বাজার')}</b>
                        <small>{l('Cash wallet', 'নগদ টাকা')}</small>
                      </span>
                      <strong>{money(-125000n)}</strong>
                    </div>
                  </div>
                </>
              )}
              {view === 'accounts' && (
                <div className="preview-panel account-view">
                  <div className="panel-heading">
                    <h3>{l('All your money, together.', 'সব টাকার হিসাব এক জায়গায়।')}</h3>
                    <span>{l('3 sample accounts', '৩টি নমুনা অ্যাকাউন্ট')}</span>
                  </div>
                  {accounts.map((account) => (
                    <div className="sample-account" key={account.icon}>
                      <AccountIcon image={accountIcons[account.icon]} className="mini-icon" />
                      <span>
                        <b>{account.name}</b>
                        <small>{account.kind}</small>
                      </span>
                      <b>{money(account.minor)}</b>
                    </div>
                  ))}
                  <div className="sample-account account-total">
                    <span>{l('Liquid balance', 'মোট তরল ব্যালেন্স')}</span>
                    <b>{money(19080000n)}</b>
                  </div>
                </div>
              )}
              {view === 'planning' && (
                <div className="preview-panel planning-view">
                  <div className="panel-heading">
                    <h3>{l('Make room for tomorrow.', 'আগামীর জন্য সঞ্চয়।')}</h3>
                    <span className="status-badge">{l('Coming Soon', 'শীঘ্রই আসছে')}</span>
                  </div>
                  <p>
                    {l(
                      'An illustration of the planned budgets and savings experience.',
                      'পরিকল্পিত বাজেট ও সঞ্চয় সুবিধার একটি নমুনা।',
                    )}
                  </p>
                  <div className="goal-heading">
                    <span className="mini-icon">◎</span>
                    <div>
                      <b>{l('Emergency fund', 'জরুরি তহবিল')}</b>
                      <small>{l('Sample savings goal', 'নমুনা সঞ্চয়ের লক্ষ্য')}</small>
                    </div>
                    <b>{locale === 'bn' ? '৪৫%' : '45%'}</b>
                  </div>
                  <div className="progress-track">
                    <i style={{ width: '45%' }} />
                  </div>
                  <div className="goal-amounts">
                    <span>{money(4500000n)}</span>
                    <span>{money(10000000n)}</span>
                  </div>
                  <p className="preview-footnote">
                    {l(
                      'Try the savings calculator below to plan your own monthly target.',
                      'নিজের মাসিক সঞ্চয় পরিকল্পনার জন্য নিচের ক্যালকুলেটর ব্যবহার করুন।',
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="preview-bottom">
          <span className="status-dot" aria-hidden="true" />
          {l(
            'Illustrative preview · fictional balances and activity',
            'নমুনা দৃশ্য · সব ব্যালেন্স ও কার্যক্রম কাল্পনিক',
          )}
        </div>
      </div>
      <div className="scene-wallet" aria-hidden="true">
        <div className="scene-wallet-top">
          <AccountIcon image={accountIcons.bkash} className="wallet-monogram" />
          <span>
            bKash<small>{l('Sample wallet', 'নমুনা ওয়ালেট')}</small>
          </span>
          <span className="scene-wallet-arrow">↗</span>
        </div>
        <strong>{money(885000n)}</strong>
        <span className="scene-card-foot">
          {l('Every pocket. Accounted for.', 'প্রতিটি ওয়ালেটের হিসাব একসঙ্গে।')}
        </span>
      </div>
      <div className="scene-goal" aria-hidden="true">
        <div className="scene-goal-ring">
          <span>{l('45%', '৪৫%')}</span>
        </div>
        <div>
          <span className="scene-card-kicker">
            {l('A LITTLE FOR TOMORROW', 'আগামীর জন্য একটু সঞ্চয়')}
          </span>
          <b>{l('Emergency fund', 'জরুরি তহবিল')}</b>
          <small>{l('Sample goal · Coming Soon', 'নমুনা লক্ষ্য · শীঘ্রই আসছে')}</small>
        </div>
      </div>
    </div>
  );
}
