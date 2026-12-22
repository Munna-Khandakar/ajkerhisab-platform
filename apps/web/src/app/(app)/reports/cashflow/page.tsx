import type { Metadata } from 'next';
import { CashflowReportPage } from '@/components/pages/reports';

export const metadata: Metadata = { title: 'Cash flow' };

export default function ReportRoute() {
  return <CashflowReportPage />;
}
