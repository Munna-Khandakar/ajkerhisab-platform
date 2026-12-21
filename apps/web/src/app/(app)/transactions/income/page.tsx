import type { Metadata } from 'next';
import { TransactionsPage } from '@/components/pages/transactions';

export const metadata: Metadata = { title: 'Income' };

export default function IncomeRoute() {
  return <TransactionsPage view="income" />;
}
