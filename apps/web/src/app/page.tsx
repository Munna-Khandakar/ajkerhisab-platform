import { Suspense } from 'react';
import { Brand, Card, CardDescription, CardTitle, ThemeToggle } from '@ajkerhisab/ui';
import { formatMoney, money } from '@ajkerhisab/money';
import { t } from '@ajkerhisab/i18n';
import { ApiStatus } from '@/components/api-status';

/**
 * Phase 1 foundation page. It proves the workspace packages, design tokens and API
 * connectivity; the application shell and onboarding replace it in Phase 2.
 */
export default function HomePage() {
  const sample = money(123_456_750n);
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-5 py-10">
      <header className="flex items-center justify-between gap-4">
        <Brand tagline={t('bn', 'brand.tagline')} />
        <ThemeToggle label={t('en', 'common.theme.toggle')} />
      </header>

      <section aria-labelledby="foundation-title" className="grid gap-2">
        <h1 id="foundation-title" className="text-3xl font-extrabold tracking-tight">
          Engineering foundation
        </h1>
        <p className="text-muted-foreground">
          This is a Phase 1 placeholder for the dashboard at app.ajkerhisab.com. Sign-in, onboarding
          and Personal Finance arrive in later phases.
        </p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="grid gap-3">
          <CardTitle>Services</CardTitle>
          <Suspense fallback={<CardDescription>Checking services…</CardDescription>}>
            <ApiStatus />
          </Suspense>
        </Card>
        <Card className="grid gap-3">
          <CardTitle>Shared packages</CardTitle>
          <CardDescription>Exact money formatting from @ajkerhisab/money:</CardDescription>
          <p className="tabular text-2xl font-bold" data-testid="money-en">
            {formatMoney(sample)}
          </p>
          <p className="tabular text-2xl font-bold font-bangla" lang="bn" data-testid="money-bn">
            {formatMoney(sample, { locale: 'bn' })}
          </p>
        </Card>
      </div>
    </main>
  );
}
