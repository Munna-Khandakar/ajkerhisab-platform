import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { uuidSchema } from '@ajkerhisab/contracts';
import { AccountDetail } from '@/components/pages/account-detail';

export const metadata: Metadata = { title: 'Account' };

export default async function AccountPage({ params }: PageProps<'/accounts/[accountId]'>) {
  const { accountId } = await params;
  // Data loads client-side with the user's session; only the id's shape is checked here.
  if (!uuidSchema.safeParse(accountId).success) notFound();
  return <AccountDetail accountId={accountId} />;
}
