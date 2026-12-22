import type { Metadata } from 'next';
import { RecurringPage } from '@/components/pages/recurring';

export const metadata: Metadata = { title: 'Recurring transactions' };

export default function RecurringRoute() {
  return <RecurringPage />;
}
