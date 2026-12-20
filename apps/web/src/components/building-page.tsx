'use client';

import { Hammer } from 'lucide-react';
import Link from 'next/link';
import type { MessageKey } from '@ajkerhisab/i18n';
import { Badge, Button, Card } from '@ajkerhisab/ui';
import { useT } from './i18n-provider';
import { PageHeader } from './states';

/** Honest empty state for pages that are not implemented yet. Never shows fake data. */
export function BuildingPage({ label }: { label: MessageKey }) {
  const tr = useT();
  return (
    <>
      <PageHeader title={tr(label)} />
      <Card className="grid justify-items-start gap-3 p-8">
        <Hammer aria-hidden className="size-8 text-emerald" />
        <Badge>{tr('nav.soon')}</Badge>
        <h2 className="text-xl font-bold">{tr('building.title', { page: tr(label) })}</h2>
        <p className="max-w-xl text-muted-foreground">{tr('building.body')}</p>
        <Button asChild variant="primary">
          <Link href="/dashboard">{tr('building.back')}</Link>
        </Button>
      </Card>
    </>
  );
}
