import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { uuidSchema } from '@ajkerhisab/contracts';
import { PageSkeleton } from '@/components/page-skeleton';
import { AccountDetail } from '@/components/pages/account-detail';

export const metadata: Metadata = { title: 'Account' };

/** Reads the URL inside Suspense so the app shell stays shareable across links (instant navigation). */
async function Detail({ params }: Pick<PageProps<'/accounts/[accountId]'>, 'params'>) {
  const { accountId } = await params;
  // Data loads client-side with the user's session; only the id's shape is checked here.
  if (!uuidSchema.safeParse(accountId).success) notFound();
  return <AccountDetail accountId={accountId} />;
}

export default function AccountPage({ params }: PageProps<'/accounts/[accountId]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Detail params={params} />
    </Suspense>
  );
}
