import type { Metadata } from 'next';
import { TransactionsPage } from '@/components/pages/transactions';

export const metadata: Metadata = { title: 'Account transfers' };

/** Explicit route: `/accounts/[accountId]` would otherwise match it. */
export default function AccountTransfersRoute() {
  return <TransactionsPage view="movements" />;
}
