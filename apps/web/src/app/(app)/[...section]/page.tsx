import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { t } from '@ajkerhisab/i18n';
import { BuildingPage } from '@/components/building-page';
import { PageSkeleton } from '@/components/page-skeleton';
import { buildingPages, findPage } from '@/lib/navigation';

/** Personal Finance pages that arrive with the ledger. Only known paths exist; others 404. */
export function generateStaticParams() {
  return buildingPages
    .filter((p) => !explicitRoutes.has(p.href))
    .map((p) => ({ section: p.href.slice(1).split('/') }));
}

/** Building pages that have their own route file (because a dynamic sibling would match). */
const explicitRoutes = new Set(['/accounts/transfers']);

export async function generateMetadata({ params }: PageProps<'/[...section]'>): Promise<Metadata> {
  const page = findPage(`/${(await params).section.join('/')}`);
  return { title: page ? t('en', page.label) : 'Not found' };
}

/** Reads the URL inside Suspense so the app shell stays shareable across links (instant navigation). */
async function Section({ params }: Pick<PageProps<'/[...section]'>, 'params'>) {
  const page = findPage(`/${(await params).section.join('/')}`);
  if (!page || page.status !== 'building') notFound();
  return <BuildingPage label={page.label} />;
}

export default function SectionPage({ params }: PageProps<'/[...section]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Section params={params} />
    </Suspense>
  );
}
