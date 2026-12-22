import type { Metadata } from 'next';
import { BillsPage } from '@/components/pages/bills';

export const metadata: Metadata = { title: 'Bills & subscriptions' };

export default function BillsRoute() {
  return <BillsPage />;
}
