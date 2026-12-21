import type { Metadata } from 'next';
import { PayeesPage } from '@/components/pages/payees';

export const metadata: Metadata = { title: 'Payees' };

export default function PayeesRoute() {
  return <PayeesPage />;
}
