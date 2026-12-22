import type { Metadata } from 'next';
import { DebtsPage } from '@/components/pages/debts';

export const metadata: Metadata = { title: 'Debt & lending' };

export default function DebtRoute() {
  return <DebtsPage />;
}
