'use client';

import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Card, Skeleton } from '@ajkerhisab/ui';
import { ApiRequestError } from '@/lib/client-api';
import { useT } from './i18n-provider';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="grid gap-1">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle ? <p className="max-w-2xl text-muted-foreground">{subtitle}</p> : null}
      </div>
      {actions}
    </div>
  );
}

export function LoadingCards({ count = 3 }: { count?: number }) {
  const tr = useT();
  return (
    <div aria-busy="true" aria-live="polite" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <span className="sr-only">{tr('common.loading')}</span>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-36 rounded-lg" />
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const tr = useT();
  const offline = error instanceof ApiRequestError && error.status === 0;
  return (
    <Card role="alert" className="flex flex-wrap items-center gap-3">
      <AlertCircle aria-hidden className="size-5 text-danger" />
      <p className="flex-1 text-sm">{tr(offline ? 'common.offline' : 'common.error')}</p>
      <Button onClick={onRetry}>{tr('common.retry')}</Button>
    </Card>
  );
}
