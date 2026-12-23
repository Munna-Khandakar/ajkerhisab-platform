'use client';

import Link from 'next/link';
import { BarChart3 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card, CardDescription, CardTitle } from '@ajkerhisab/ui';
import { useT } from '../i18n-provider';

export const th = 'py-2 pr-3 font-semibold';
export const td = 'py-2.5 pr-3 whitespace-nowrap tabular-nums';

export function Panel({
  id,
  title,
  description,
  action,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card
      role="region"
      className="grid min-w-0 content-start gap-4 break-inside-avoid"
      aria-labelledby={id}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle id={id}>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function EmptyReport({ message }: { message?: string } = {}) {
  const tr = useT();
  return (
    <div className="grid justify-items-start gap-2 py-2">
      <BarChart3 aria-hidden className="size-8 text-subtle" />
      <p className="font-semibold">{message ?? tr('reports.empty')}</p>
      {message ? null : <p className="text-sm text-muted-foreground">{tr('reports.emptyHint')}</p>}
    </div>
  );
}

export function MoreLink({ href }: { href: string }) {
  const tr = useT();
  return (
    <Link
      href={href}
      className="shrink-0 text-sm font-semibold underline-offset-4 hover:underline print:hidden"
    >
      {tr('reports.more')}
    </Link>
  );
}
