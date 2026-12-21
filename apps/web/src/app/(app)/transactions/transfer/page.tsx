import type { Metadata } from 'next';
import { TransactionsPage } from '@/components/pages/transactions';

export const metadata: Metadata = { title: 'Transfers' };

export default function TransfersRoute() {
  return <TransactionsPage view="transfer" />;
}
