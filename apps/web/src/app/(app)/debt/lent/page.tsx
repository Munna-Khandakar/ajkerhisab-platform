import type { Metadata } from 'next';
import { DebtsPage } from '@/components/pages/debts';

export const metadata: Metadata = { title: 'Money lent' };

export default function DebtRoute() {
  return <DebtsPage direction="lent" />;
}
