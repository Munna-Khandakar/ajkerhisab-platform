import type { Metadata } from 'next';
import { TransactionsPage } from '@/components/pages/transactions';

export const metadata: Metadata = { title: 'Transactions' };

export default function TransactionsRoute() {
  return <TransactionsPage />;
}
