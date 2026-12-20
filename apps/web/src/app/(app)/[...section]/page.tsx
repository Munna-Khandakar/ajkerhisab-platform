import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { t } from '@ajkerhisab/i18n';
import { BuildingPage } from '@/components/building-page';
import { buildingPages, findPage } from '@/lib/navigation';

/** Personal Finance pages that arrive with the ledger. Only known paths exist; others 404. */
export function generateStaticParams() {
  return buildingPages.map((p) => ({ section: p.href.slice(1).split('/') }));
}

export async function generateMetadata({ params }: PageProps<'/[...section]'>): Promise<Metadata> {
  const page = findPage(`/${(await params).section.join('/')}`);
  return { title: page ? t('en', page.label) : 'Not found' };
}

export default async function SectionPage({ params }: PageProps<'/[...section]'>) {
  const page = findPage(`/${(await params).section.join('/')}`);
  if (!page || page.status !== 'building') notFound();
  return <BuildingPage label={page.label} />;
}
