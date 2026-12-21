import type { Metadata } from 'next';
import { BudgetsPage } from '@/components/pages/budgets';

export const metadata: Metadata = { title: 'Budgets' };

export default function Budgets() {
  return <BudgetsPage />;
}
