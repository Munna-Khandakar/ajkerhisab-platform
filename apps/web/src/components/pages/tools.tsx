'use client';

import { ArrowRight, Calculator, Landmark, PiggyBank } from 'lucide-react';
import Link from 'next/link';
import type { MessageKey } from '@ajkerhisab/i18n';
import { Card } from '@ajkerhisab/ui';
import { useT } from '../i18n-provider';
import { PageHeader } from '../states';

const TOOLS: { href: string; title: MessageKey; body: MessageKey; icon: typeof Calculator }[] = [
  {
    href: '/tools/tax',
    title: 'nav.calculators.tax',
    body: 'taxCalc.subtitle',
    icon: Calculator,
  },
  {
    href: '/tools/savings',
    title: 'nav.calculators.savings',
    body: 'savingsCalc.subtitle',
    icon: PiggyBank,
  },
  {
    href: '/tools/loan',
    title: 'nav.calculators.loan',
    body: 'loanCalc.subtitle',
    icon: Landmark,
  },
];

/** All calculators (route 21, `tools`): a card for each, as in the prototype's hub. */
export function ToolsPage() {
  const tr = useT();
  return (
    <>
      <PageHeader title={tr('nav.calculators.all')} subtitle={tr('tools.subtitle')} />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="tools-list">
        {TOOLS.map(({ href, title, body, icon: Icon }) => (
          <li key={href}>
            <Card className="relative grid h-full content-start gap-3 focus-within:ring-2 focus-within:ring-ring">
              <Icon aria-hidden className="size-6 text-brand-accent" />
              <h2 className="text-lg font-bold">
                <Link
                  href={href}
                  className="after:absolute after:inset-0 focus-visible:outline-none"
                >
                  {tr(title)}
                </Link>
              </h2>
              <p className="text-sm text-muted-foreground">{tr(body)}</p>
              <span
                aria-hidden
                className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-brand-accent"
              >
                {tr('tools.open')}
                <ArrowRight className="size-4" />
              </span>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
