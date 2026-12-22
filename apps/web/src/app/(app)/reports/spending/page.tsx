import type { Metadata } from 'next';
import { SpendingReportPage } from '@/components/pages/reports';

export const metadata: Metadata = { title: 'Spending' };

export default function ReportRoute() {
  return <SpendingReportPage />;
}
